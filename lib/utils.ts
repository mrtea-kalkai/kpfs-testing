import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "CHF 0";
  // Remove unnecessary decimals for whole numbers
  const formatted = amount % 1 === 0
    ? amount.toLocaleString('de-CH')
    : amount.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `CHF ${formatted}`;
}

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("de-CH").format(d);
}
