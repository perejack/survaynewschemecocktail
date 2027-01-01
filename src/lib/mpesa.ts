import { toast } from "sonner";

// MegaPay M-Pesa STK Push Integration
// All requests go through /api/payhero/initiate and /api/payhero/status (Vercel serverless).
// Those handlers call megapay.co.ke directly — no payhero credentials needed here.

export class MpesaService {
  static formatPhone(phone: string): string {
    let cleaned = phone.replace(/\D/g, "");
    if (cleaned.startsWith("0")) cleaned = "254" + cleaned.substring(1);
    if (cleaned.startsWith("+")) cleaned = cleaned.substring(1);
    if (cleaned.startsWith("2540") && cleaned.length === 13) cleaned = "254" + cleaned.substring(4);
    if (!cleaned.startsWith("254")) cleaned = "254" + cleaned;
    return cleaned;
  }

  static async initiateSTKPush(
    phoneNumber: string,
    amount: number,
    reference?: string,
    _userId?: string,
    _description?: string,
  ): Promise<{ success: boolean; checkoutRequestId?: string; error?: string }> {
    const formattedPhone = this.formatPhone(phoneNumber);
    const roundedAmount = Math.max(1, Math.round(Number(amount)));
    const externalReference = reference || `SURVEYKE-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    try {
      const response = await fetch("/api/payhero/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: formattedPhone,
          phoneNumber: formattedPhone,
          amount: roundedAmount,
          description: _description || "SurveyTaskKenya payment",
          reference: externalReference,
          referencePrefix: "SURVEYKE",
        }),
      });

      const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;

      if (response.ok && data && data.success !== false) {
        const checkoutId =
          (typeof data.checkoutId === "string" ? data.checkoutId : null) ??
          (typeof data.checkoutRequestId === "string" ? data.checkoutRequestId : null);

        if (checkoutId) {
          toast.success("STK Push sent! Check your phone and enter PIN.");
          return { success: true, checkoutRequestId: checkoutId };
        }
      }

      const errMsg =
        (typeof data?.message === "string" ? data.message : null) ??
        (typeof data?.error === "string" ? data.error : null) ??
        "Payment initiation failed";

      return { success: false, error: errMsg };
    } catch (err) {
      console.error("MegaPay STK Push Error:", err);
      return {
        success: false,
        error: err instanceof Error ? err.message : "Failed to initiate payment",
      };
    }
  }

  static async getPaymentStatus(
    checkoutRequestId: string,
  ): Promise<"completed" | "failed" | "pending"> {
    try {
      const response = await fetch("/api/payhero/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkoutId: checkoutRequestId }),
      });

      const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;

      if (!response.ok || !data || data.status === "error") return "pending";

      const status = String(data.status ?? data.state ?? "").toLowerCase();
      const resultDesc = String(data.resultDesc ?? "").toLowerCase();

      if (status === "paid" || status === "success" || status === "completed") return "completed";

      if (
        status === "failed" || status === "cancelled" || status === "canceled" ||
        resultDesc.includes("cancel") || resultDesc.includes("insufficient") ||
        resultDesc.includes("wrong pin") || resultDesc.includes("invalid pin") ||
        resultDesc.includes("timed out") || resultDesc.includes("timeout")
      ) return "failed";

      return "pending";
    } catch {
      return "pending";
    }
  }
}

// Global polling manager (24 attempts × 5s = 2 minutes)
export async function pollPaymentStatus(
  checkoutId: string,
  onSuccess: (receipt?: string) => void,
  onFailed: (msg: string) => void,
  maxAttempts = 24,
): Promise<void> {
  let attempts = 0;
  const checkStatus = async () => {
    if (attempts >= maxAttempts) {
      onFailed(
        "Confirmation is taking longer than expected. If you received the M-Pesa deduction, please wait 2 minutes — your account will be updated automatically.",
      );
      return;
    }
    attempts++;
    try {
      const status = await MpesaService.getPaymentStatus(checkoutId);
      if (status === "completed") { onSuccess(); return; }
      if (status === "failed") { onFailed("Payment was not completed. Please try again."); return; }
      setTimeout(checkStatus, 5000);
    } catch {
      setTimeout(checkStatus, 5000);
    }
  };
  setTimeout(checkStatus, 5000);
}

// Convenience wrapper functions (keep existing call signatures)
export async function initiateSTK(
  phone: string,
  amount: number,
  reference?: string,
): Promise<{ success: boolean; checkoutId?: string | undefined; message: string }> {
  const res = await MpesaService.initiateSTKPush(phone, amount, reference);
  if (res.success && res.checkoutRequestId) {
    return { success: true, checkoutId: res.checkoutRequestId, message: "STK Push sent to your phone. Enter your PIN." };
  }
  return { success: false, message: res.error || "Payment failed" };
}

export const pollSTKStatus = pollPaymentStatus;
