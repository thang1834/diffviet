export function total(items: { price: number, qty: number }[], taxRate = 0.1): number {
  let sum = 0
  for (const item of items) sum += item.price * item.qty
  return sum * (1 + taxRate)
}
