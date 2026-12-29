"use client";

import { useState } from "react";
import { CheckCircle2, Lock, ShieldCheck, X, Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR } from "@/lib/format";
import type { CheckoutOrder, Payment } from "@/lib/types";

interface CheckoutModalProps {
  order: CheckoutOrder;
  onClose: () => void;
  onSuccess: (payment: Payment) => void;
}

export function CheckoutModal({ order, onClose, onSuccess }: CheckoutModalProps) {
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Payment | null>(null);

  const baseAmt = parseFloat(order.amount_inr || "0");
  const isCreditsPack = order.description.toLowerCase().includes("credits");
  const creatorShare = isCreditsPack ? 0 : baseAmt * 0.85;
  const platformFee = isCreditsPack ? baseAmt : baseAmt * 0.15;

  const handleConfirm = async () => {
    setProcessing(true);
    setError(null);
    try {
      const paymentId = order.sandbox_payment_id || `pay_sbx_${Date.now()}`;
      const signature = order.sandbox_signature || "missing";
      const verified = await apiFetch<Payment>("/payments/verify", {
        method: "POST",
        body: JSON.stringify({
          payment_id: order.payment_id,
          provider_order_id: order.provider_order_id,
          provider_payment_id: paymentId,
          provider_signature: signature,
        }),
      });
      setDone(verified);
      onSuccess(verified);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment verification failed");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Secure Checkout</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {done ? (
            <div className="text-center py-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">Payment Verified!</h3>
              <p className="mt-1 text-sm text-slate-600">
                Invoice <span className="font-mono font-semibold text-slate-800">{done.invoice_number}</span> has been recorded in the immutable ledger.
              </p>
              <button
                onClick={onClose}
                className="mt-6 w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Continue
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Order Summary</p>
                <p className="mt-1 text-sm font-bold text-slate-900">{order.description}</p>
                <p className="mt-0.5 text-[11px] font-mono text-slate-500">Order: {order.provider_order_id}</p>

                <div className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-sm tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>Base price</span>
                    <span>{formatINR(order.amount_inr, 2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>GST (18%)</span>
                    <span>{formatINR(order.tax_inr, 2)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-2 text-base">
                    <span>Total payable</span>
                    <span>{formatINR(order.gross_amount_inr, 2)}</span>
                  </div>
                </div>
              </div>

              {!isCreditsPack && (
                <div className="mt-4 rounded-xl bg-emerald-50/70 border border-emerald-200 p-3 text-xs text-emerald-800">
                  <p className="font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Transparent 85% / 15% Marketplace Split
                  </p>
                  <p className="mt-1 tabular-nums">
                    Creator receives <strong>{formatINR(creatorShare, 2)}</strong> (85%) · AgentHub commission <strong>{formatINR(platformFee, 2)}</strong> (15%) before taxes &amp; gateway fees.
                  </p>
                </div>
              )}

              <div className="mt-4 rounded-xl bg-indigo-50/60 border border-indigo-100 p-3 text-xs text-indigo-800">
                <strong>Sandbox Mode ({order.provider}):</strong> Clicking pay simulates Razorpay test capture and performs real server-side HMAC-SHA256 signature verification.
              </div>

              {error && (
                <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <button
                onClick={handleConfirm}
                disabled={processing}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 transition"
              >
                {processing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying with server...
                  </>
                ) : (
                  `Pay ${formatINR(order.gross_amount_inr, 2)} via Sandbox`
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
