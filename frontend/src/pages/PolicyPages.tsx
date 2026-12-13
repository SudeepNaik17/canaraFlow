import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';

interface PolicyShellProps {
  title: string;
  updatedAt: string;
  children: React.ReactNode;
}

function PolicyShell({ title, updatedAt, children }: PolicyShellProps) {
  return (
    <div className="min-h-screen bg-[#07060E] text-[#F8FAFC] flex flex-col">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#07060E]/85 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-white/80 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <span className="text-xs font-bold tracking-[0.18em] text-[#D4AF37]">
            CANARA FLOW
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div className="space-y-2 border-b border-white/10 pb-6">
          <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] text-[#A78BFA] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Institutional Policy</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-white">{title}</h1>
          <p className="text-xs text-white/55">Last updated: {updatedAt}</p>
        </div>

        <div className="space-y-6 text-sm text-white/80 leading-relaxed">{children}</div>
      </main>

      <footer className="border-t border-white/10 bg-white/[0.02] py-8 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-white/60">
          <span>© 2026–27 Canara Engineering College, Mangaluru</span>
          <div className="flex flex-wrap gap-4">
            <Link to="/terms" className="hover:text-white">Terms &amp; Conditions</Link>
            <Link to="/privacy" className="hover:text-white">Privacy Policy</Link>
            <Link to="/refund-policy" className="hover:text-white">Refund Policy</Link>
            <Link to="/contact" className="hover:text-white">Contact Us</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function TermsPage() {
  return (
    <PolicyShell title="Terms & Conditions" updatedAt="December 2026">
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">1. Acceptance of Terms</h2>
        <p>
          Welcome to Canara Flow (https://canara-flow.vercel.app), the official digital institutional workflow and fee payment portal for Canara Engineering College, Mangaluru. By accessing or using this platform, you agree to comply with these Terms and Conditions and all applicable institutional regulations.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">2. Authorized Use</h2>
        <p>
          Portal accounts are issued strictly to authorized students, faculty mentors, Heads of Department (HODs), and administrative officers. You are responsible for maintaining the confidentiality of your login credentials and for all activities performed under your account.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">3. Online Fee Payments</h2>
        <p>
          College tuition fees, hostel fees, and approved institutional dues may be paid securely online through our authorized payment gateway partner, Razorpay. Students may pay in full or in approved partial installments. All transactions are verified via HMAC-SHA256 signatures before receipts are generated.
        </p>
        <p>
          Digital PDF receipts containing the payment ID, UTR reference (where provided by the bank/UPI network), and installment details are issued automatically upon successful verification.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">4. Pricing &amp; Currency</h2>
        <p>
          All fee amounts displayed on Canara Flow are listed in Indian Rupees (INR / ₹) and are determined by Canara Engineering College Administration.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">5. Limitation of Liability</h2>
        <p>
          While we make every effort to ensure uninterrupted access and accurate records, Canara Engineering College shall not be held liable for temporary network outages, banking delays, or payment gateway downtime beyond our reasonable control.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">6. Contact for Queries</h2>
        <p>
          For any questions regarding these Terms, please contact us at{' '}
          <a href="mailto:principal@canaraengineering.in" className="text-[#A78BFA] hover:underline">
            principal@canaraengineering.in
          </a>{' '}
          or visit our <Link to="/contact" className="text-[#A78BFA] hover:underline">Contact Us</Link> page.
        </p>
      </section>
    </PolicyShell>
  );
}

export function PrivacyPage() {
  return (
    <PolicyShell title="Privacy Policy" updatedAt="December 2026">
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">1. Information We Collect</h2>
        <p>
          Canara Flow collects only the institutional information necessary to deliver academic, administrative, mentoring, placement, and fee-payment services. This includes your full name, University Seat Number (USN) or employee ID, institutional email address, department, semester, academic records, fee payment status, and submitted requests.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">2. Payment Information Security</h2>
        <p>
          Online payments are processed directly by <strong>Razorpay</strong>, a PCI-DSS compliant payment gateway. Canara Flow does <strong>not</strong> store your credit/debit card numbers, CVV, UPI PIN, or net-banking passwords on our servers. We only store transaction references (Razorpay order ID, payment ID, UTR reference, amount paid, and verification status) to generate official receipts and maintain fee ledgers.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">3. How We Use Your Data</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>Authenticating users with strict Role-Based Access Control (Student, Faculty, HOD, Admin).</li>
          <li>Processing and verifying college and hostel fee payments and issuing PDF receipts.</li>
          <li>Routing leave, fee, document, and grievance requests to the appropriate department.</li>
          <li>Supporting academic tracking, mentor feedback, and internship/placement workflows.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">4. Data Sharing &amp; Protection</h2>
        <p>
          We do not sell, rent, or trade personal data to third parties. Information is shared strictly with authorized institutional staff (based on role and department) and trusted service providers (such as Razorpay for payments and secure cloud database infrastructure) solely to operate the portal.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">5. Your Rights &amp; Contact</h2>
        <p>
          If you wish to review or correct your institutional records, please contact the College Administration Office at{' '}
          <a href="mailto:principal@canaraengineering.in" className="text-[#A78BFA] hover:underline">
            principal@canaraengineering.in
          </a>.
        </p>
      </section>
    </PolicyShell>
  );
}

export function RefundPage() {
  return (
    <PolicyShell title="Refund & Cancellation Policy" updatedAt="December 2026">
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">1. General Policy</h2>
        <p>
          All college tuition fees, hostel fees, and other institutional payments made through Canara Flow (https://canara-flow.vercel.app) are governed by the official fee rules of Canara Engineering College and Visvesvaraya Technological University (VTU).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">2. Duplicate or Failed Transactions</h2>
        <p>
          If an amount is debited from your bank account/UPI during a failed transaction, or if a duplicate payment is accidentally recorded against the same fee item:
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li>Most failed transactions are automatically reversed by your bank or Razorpay within <strong>5–7 working days</strong>.</li>
          <li>For duplicate verified payments, please submit a Fee Issue request through the portal or email Administration with your USN, payment ID, and UTR number.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">3. Refund Eligibility &amp; Cancellation</h2>
        <p>
          Completed fee payments cannot be self-cancelled online. Refunds for excess payments, scholarship adjustments, or admission cancellations are processed strictly after verification and approval by the Accounts &amp; Administration Department.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">4. Refund Timeline</h2>
        <p>
          Once approved by Administration, eligible refunds will be credited back to the original payment source within <strong>7–10 business days</strong>.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-white">5. Support</h2>
        <p>
          For refund or payment reconciliation queries, contact{' '}
          <a href="mailto:principal@canaraengineering.in" className="text-[#A78BFA] hover:underline">
            principal@canaraengineering.in
          </a>{' '}
          with your Razorpay Payment ID and Student USN.
        </p>
      </section>
    </PolicyShell>
  );
}

export function ContactPage() {
  return (
    <PolicyShell title="Contact Us" updatedAt="December 2026">
      <p>
        For support regarding Canara Flow portal access, fee payments, receipts, refunds, or academic workflows, please reach out using the details below.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
        <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
          <div className="flex items-center gap-2 text-[#D4AF37] font-semibold text-xs uppercase tracking-wider">
            <MapPin className="w-4 h-4" />
            <span>Registered Campus Address</span>
          </div>
          <p className="text-white font-semibold">Canara Engineering College</p>
          <p className="text-xs text-white/70 leading-relaxed">
            Benjanapadavu, Bantwal Taluk,<br />
            Mangaluru, Karnataka 574219, India
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
          <div className="flex items-center gap-2 text-[#D4AF37] font-semibold text-xs uppercase tracking-wider">
            <Mail className="w-4 h-4" />
            <span>Email &amp; Support Hours</span>
          </div>
          <p>
            <a href="mailto:principal@canaraengineering.in" className="text-white font-semibold hover:text-[#A78BFA]">
              principal@canaraengineering.in
            </a>
          </p>
          <p className="text-xs text-white/70">Monday – Saturday, 09:00 AM – 05:00 PM IST</p>
        </div>

        <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2 sm:col-span-2">
          <div className="flex items-center gap-2 text-[#D4AF37] font-semibold text-xs uppercase tracking-wider">
            <Phone className="w-4 h-4" />
            <span>Payment &amp; Technical Desk</span>
          </div>
          <p className="text-xs text-white/75 leading-relaxed">
            Operated by <strong>Canara Flow (CampusFlow Institutional Portal)</strong> — managed for Canara Engineering College, Mangaluru (affiliated to VTU, Belagavi and approved by AICTE, New Delhi). For failed/duplicate payment queries, please include your Student USN, Razorpay Payment ID, and transaction date.
          </p>
        </div>
      </div>
    </PolicyShell>
  );
}
