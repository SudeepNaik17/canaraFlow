import React from 'react'
import { Download, FileText, X } from 'lucide-react'
import { downloadProtectedFile } from '../services/api'
import type { GrievanceRequestItem } from '../types'
import { StatusBadge } from './StatusBadge'

interface RequestDetailModalProps {
  request: GrievanceRequestItem | null
  onClose: () => void
}

export function RequestDetailModal({ request, onClose }: RequestDetailModalProps) {
  if (!request) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white border border-slate-200 rounded-md shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-xs font-semibold text-blue-900">{request.request_code}</span>
            <StatusBadge value={request.status} />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{request.title}</h3>
            <p className="mt-1 text-slate-600 leading-relaxed">{request.description}</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-md">
            <div>
              <div className="text-slate-500">Requester</div>
              <div className="font-medium text-slate-900">{request.requester_name}</div>
              <div className="font-mono text-[11px] text-slate-500">{request.requester_identifier}</div>
            </div>
            <div>
              <div className="text-slate-500">Department</div>
              <div className="font-medium text-slate-900">{request.department_code}</div>
              <div className="text-[11px] text-slate-500">{request.semester_or_designation || request.requester_role}</div>
            </div>
            <div>
              <div className="text-slate-500">Routed Authority</div>
              <div className="font-medium text-blue-900">
                {request.assigned_authority} ({request.assigned_department})
              </div>
              <div className="text-[11px] text-slate-500">{request.assigned_to_name || 'Department Queue'}</div>
            </div>
            {request.from_date && (
              <div>
                <div className="text-slate-500">From Date</div>
                <div className="font-mono text-slate-900">{request.from_date}</div>
              </div>
            )}
            {request.to_date && (
              <div>
                <div className="text-slate-500">To Date</div>
                <div className="font-mono text-slate-900">{request.to_date}</div>
              </div>
            )}
            <div>
              <div className="text-slate-500">Submitted On</div>
              <div className="font-mono text-slate-900">{new Date(request.created_at).toLocaleString()}</div>
            </div>
          </div>

          {request.remarks && (
            <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-md text-slate-800">
              <strong>Latest Authority Remarks:</strong> {request.remarks}
            </div>
          )}

          {/* Attachments */}
          {(request.supporting_doc_name || request.response_doc_name) && (
            <div className="flex flex-wrap gap-2.5">
              {request.supporting_doc_name && (
                <button
                  type="button"
                  onClick={() =>
                    downloadProtectedFile(`/api/requests/${request.id}/download/supporting`, request.supporting_doc_name!)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                >
                  <FileText className="w-3.5 h-3.5 text-blue-900" />
                  <span>Supporting Doc: {request.supporting_doc_name}</span>
                  <Download className="w-3.5 h-3.5" />
                </button>
              )}
              {request.response_doc_name && (
                <button
                  type="button"
                  onClick={() =>
                    downloadProtectedFile(`/api/requests/${request.id}/download/response`, request.response_doc_name!)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Issued Document: {request.response_doc_name}</span>
                </button>
              )}
            </div>
          )}

          {/* History Timeline */}
          <div className="space-y-2">
            <div className="font-semibold text-slate-900">Request Status History</div>
            <div className="space-y-2">
              {request.history.map((h) => (
                <div key={h.id} className="p-2.5 border border-slate-200 rounded bg-slate-50 flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge value={h.status} />
                      <span className="font-medium text-slate-900">{h.actor_name}</span>
                      <span className="uppercase text-[10px] text-slate-500">({h.actor_role})</span>
                    </div>
                    {h.remarks && <p className="mt-1 text-slate-600">{h.remarks}</p>}
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    {new Date(h.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
