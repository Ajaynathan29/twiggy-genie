const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
export const money = (paise: number) => rupees.format(paise / 100);
export const orderRef = (id: string) => "#TG-" + id.slice(0, 8).toUpperCase();

export function receiptText(id: string, total: number, hinglish: boolean) {
  const ref = orderRef(id);
  return (
    (hinglish ? "Order " + ref + " place ho gaya! Total " : "Order " + ref + " placed. Total ") +
    money(total) +
    "."
  );
}

// Apply the same presentation to replies stored before short references were introduced.
export function displayReply(text: string) {
  return text
    .replace(/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi, orderRef)
    .replace(/₹(\d+(?:,\d+)*(?:\.\d{1,2})?)/g, (_, amount: string) =>
      money(Math.round(Number(amount.replaceAll(",", "")) * 100)),
    );
}
