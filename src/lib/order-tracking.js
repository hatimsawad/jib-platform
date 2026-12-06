export const ORDER_PROGRESS_STEPS = Object.freeze([
  { status: "placed", label: "تم الإرسال", message: "وصل طلبك إلى JIB وينتظر تأكيد المتجر." },
  { status: "accepted", label: "التحضير", message: "قبل المتجر طلبك ويعمل على تجهيزه." },
  { status: "assigned", label: "تعيين المندوب", message: "تم تعيين مندوب JIB، وهو متجه لاستلام طلبك." },
  { status: "picked_up", label: "في الطريق", message: "استلم المندوب طلبك وهو في طريقه إلى عنوانك." },
  { status: "delivered", label: "تم الاستلام", message: "تم تسليم الطلب. نتمنى لك تجربة طيبة مع JIB." }
]);

export function getOrderProgress(status) {
  if (status === "cancelled") return { cancelled: true, currentIndex: -1, currentStep: null };
  const currentIndex = ORDER_PROGRESS_STEPS.findIndex((step) => step.status === status);
  return {
    cancelled: false,
    currentIndex,
    currentStep: currentIndex >= 0 ? ORDER_PROGRESS_STEPS[currentIndex] : null
  };
}
