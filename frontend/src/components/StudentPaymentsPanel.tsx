import React, { useCallback, useEffect, useState } from 'react'
import { Building2, CheckCircle2, CreditCard, Download, Home, Receipt, ShieldCheck } from 'lucide-react'
import { apiRequest, downloadProtectedFile } from '../services/api'
import { StatusBadge } from './StatusBadge'

export interface StudentFeeItem {
  id: number
  student_user_id: number
  student_name: string
  student_usn: string
  student_email: string
  department_code: string
  semester?: number | null
  mentor_name?: string | null
  fee_type: 'college_fee' | 'hostel_fee'
  fee_title: string
  academic_year: string
  amount_inr: number
  paid_amount_inr: number
  remaining_amount_inr: number
  status: 'Paid' | 'Pending'
  razorpay_order_id?: string | null
  razorpay_payment_id?: string | null
  utr_number?: string | null
  payment_method?: string | null
  receipt_number?: string | null
  paid_at?: string | null
}

interface MyPaymentsResponse {
  is_hosteller: boolean
  razorpay_configured: boolean
  razorpay_key_id?: string | null
  fees: StudentFeeItem[]
}

interface CreateOrderResponse {
  order_id: string
  amount: number
  pay_amount_inr: number
  currency: string
  key_id: string
  fee_id: number
  fee_title: string
  student_name: string
  student_email: string
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void }
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true)
  return new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

export function StudentPaymentsPanel() {
  const [data, setData] = useState<MyPaymentsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [payingId, setPayingId] = useState<number | null>(null)
  const [customAmounts, setCustomAmounts] = useState<Record<number, string>>({})
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const loadPayments = useCallback(async () => {
    try {
      const res = await apiRequest<MyPaymentsResponse>('/api/payments/my')
      setData(res)
      setCustomAmounts((prev) => {
        const next = { ...prev }
        for (const f of res.fees) {
          if (next[f.id] === undefined || Number(next[f.id]) > f.remaining_amount_inr) {
            next[f.id] = String(f.remaining_amount_inr)
          }
        }
        return next
      })
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load payment records.' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadPayments()
  }, [loadPayments])

  const handlePayNow = async (fee: StudentFeeItem, payAmount: number) => {
    setBanner(null)
    if (!Number.isFinite(payAmount) || payAmount < 1 || payAmount > fee.remaining_amount_inr) {
      setBanner({
        type: 'err',
        text: `Please enter an amount between ₹1 and ₹${fee.remaining_amount_inr.toLocaleString('en-IN')}.`,
      })
      return
    }

    setPayingId(fee.id)
    try {
      const loaded = await loadRazorpayScript()
      if (!loaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay Checkout script. Check your internet connection.')
      }

      const order = await apiRequest<CreateOrderResponse>('/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({ fee_id: fee.id, pay_amount_inr: payAmount }),
      })

      const rzp = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'Canara Engineering College',
        description: `${order.fee_title} (₹${order.pay_amount_inr.toLocaleString('en-IN')})`,
        order_id: order.order_id,
        prefill: {
          name: order.student_name,
          email: order.student_email,
        },
        theme: {
          color: '#2B2520',
        },
        handler: async (response: {
          razorpay_order_id: string
          razorpay_payment_id: string
          razorpay_signature: string
        }) => {
          try {
            const verified = await apiRequest<StudentFeeItem>('/api/payments/verify', {
              method: 'POST',
              body: JSON.stringify({
                fee_id: fee.id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                paid_amount_inr: order.pay_amount_inr,
              }),
            })
            setBanner({
              type: 'ok',
              text: `₹${order.pay_amount_inr.toLocaleString('en-IN')} payment successful! Remaining balance: ₹${verified.remaining_amount_inr.toLocaleString('en-IN')}. Receipt ${verified.receipt_number} ready.`,
            })
            await loadPayments()
          } catch (err) {
            setBanner({
              type: 'err',
              text: err instanceof Error ? err.message : 'Payment verification failed.',
            })
          } finally {
            setPayingId(null)
          }
        },
        modal: {
          ondismiss: () => setPayingId(null),
        },
      })
      rzp.open()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Unable to initiate payment.' })
      setPayingId(null)
    }
  }

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-md p-6 text-xs text-slate-500">
        Loading your fee &amp; hostel payment records...
      </div>
    )
  }

  const fees = data?.fees ?? []
  const paidTotal = fees.reduce((s, f) => s + (f.paid_amount_inr || 0), 0)
  const pendingTotal = fees.reduce((s, f) => s + (f.remaining_amount_inr || 0), 0)

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`p-3.5 text-xs rounded-md border ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {banner.text}
        </div>
      )}

      {!data?.razorpay_configured && (
        <div className="p-3.5 text-xs rounded-md border bg-amber-50 border-amber-200 text-amber-900">
          Razorpay API keys (`RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`) are not configured yet in `.env`. Once added, clicking <strong>Pay with Razorpay</strong> will open Razorpay Checkout.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Total Paid (AY 2026–27)</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-700">
            ₹{paidTotal.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Remaining Balance</div>
          <div className="mt-1.5 text-2xl font-semibold text-amber-700">
            ₹{pendingTotal.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Accommodation Type</div>
          <div className="mt-1.5 text-lg font-semibold text-slate-900">
            {data?.is_hosteller ? 'Hosteller (College + Hostel)' : 'Day Scholar (College Only)'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {fees.map((fee) => {
          const isHostel = fee.fee_type === 'hostel_fee'
          const hasPaidAny = (fee.paid_amount_inr || 0) > 0
          const remaining = fee.remaining_amount_inr
          const enteredAmt = Number(customAmounts[fee.id] ?? remaining)

          return (
            <div
              key={fee.id}
              className="bg-white border border-slate-200 rounded-md p-5 shadow-sm flex flex-col justify-between space-y-4 text-xs"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                      {isHostel ? (
                        <Home className="w-4 h-4 text-slate-800" />
                      ) : (
                        <Building2 className="w-4 h-4 text-slate-800" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{fee.fee_title}</h3>
                      <p className="text-[11px] text-slate-500">
                        {isHostel ? 'Hostel Fee' : 'College Fee'} · AY {fee.academic_year}
                      </p>
                    </div>
                  </div>
                  <StatusBadge value={remaining <= 0 ? 'Completed' : hasPaidAny ? 'In Progress' : 'Pending'} />
                </div>

                <div className="pt-2 space-y-1 border-t border-slate-100">
                  <div className="flex items-baseline justify-between">
                    <span className="text-slate-500">Total Fee</span>
                    <span className="font-semibold text-slate-800">₹{fee.amount_inr.toLocaleString('en-IN')}</span>
                  </div>
                  {hasPaidAny && (
                    <div className="flex items-baseline justify-between">
                      <span className="text-slate-500">Paid So Far</span>
                      <span className="font-semibold text-emerald-700">− ₹{fee.paid_amount_inr.toLocaleString('en-IN')}</span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between">
                    <span className="text-slate-500 font-medium">Remaining Balance</span>
                    <span className="text-xl font-bold text-slate-900">
                      ₹{remaining.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              {hasPaidAny && (
                <div className="space-y-2.5">
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5 text-emerald-950">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      <span>{remaining <= 0 ? 'Fully Paid & Verified' : 'Partial Payment Verified'}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1 text-emerald-800">
                        <Receipt className="w-3.5 h-3.5" />
                        Receipt: <strong className="font-mono">{fee.receipt_number}</strong>
                      </span>
                      {fee.paid_at && (
                        <span className="text-emerald-700">
                          {new Date(fee.paid_at).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    {(fee.utr_number || fee.razorpay_payment_id) && (
                      <div className="text-[11px] font-mono text-emerald-800 space-y-0.5">
                        <div>
                          UTR / Ref: <strong>{fee.utr_number || `UTR-${(fee.razorpay_payment_id || '').slice(-10).toUpperCase()}`}</strong>
                          {fee.payment_method ? ` · ${fee.payment_method.toUpperCase()}` : ''}
                        </div>
                        {fee.razorpay_payment_id && <div>Razorpay ID: {fee.razorpay_payment_id}</div>}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadProtectedFile(
                        `/api/payments/${fee.id}/receipt`,
                        `Receipt_${fee.receipt_number || fee.id}.pdf`
                      )
                    }
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Official Receipt (PDF)</span>
                  </button>
                </div>
              )}

              {remaining > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-medium text-slate-700">
                      Enter Amount to Pay (₹1 – ₹{remaining.toLocaleString('en-IN')})
                    </label>
                    <button
                      type="button"
                      onClick={() => setCustomAmounts((prev) => ({ ...prev, [fee.id]: String(remaining) }))}
                      className="text-[11px] font-semibold text-blue-900 hover:underline cursor-pointer"
                    >
                      Pay Full (₹{remaining.toLocaleString('en-IN')})
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={remaining}
                      step="1"
                      value={customAmounts[fee.id] ?? String(remaining)}
                      onChange={(e) =>
                        setCustomAmounts((prev) => ({ ...prev, [fee.id]: e.target.value }))
                      }
                      className="w-32 px-3 py-2 text-xs font-semibold border border-slate-300 rounded-md"
                    />
                    <button
                      type="button"
                      disabled={payingId === fee.id}
                      onClick={() => handlePayNow(fee, enteredAmt)}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md cursor-pointer"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>
                        {payingId === fee.id
                          ? 'Opening Razorpay...'
                          : `Pay ₹${Number.isFinite(enteredAmt) && enteredAmt > 0 ? enteredAmt.toLocaleString('en-IN') : remaining.toLocaleString('en-IN')}`}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <ShieldCheck className="w-4 h-4 text-slate-600" />
        <span>
          Verified Razorpay payments (partial or full) are automatically visible to your assigned Mentor, Department HOD, and Administration Office.
        </span>
      </div>
    </div>
  )
}
