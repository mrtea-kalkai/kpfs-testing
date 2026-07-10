// Utility functions for formatting Swiss Franc (CHF) inputs

export const formatCHF = (value: number | string | null | undefined): string => {
  if (!value && value !== 0) return '';

  // Convert to number if string
  const numValue = typeof value === 'string' ? parseFloat(value.replace(/[',\s]/g, '')) : value;

  if (isNaN(numValue)) return '';

  // Format with Swiss locale - handle large numbers properly
  return numValue.toLocaleString('de-CH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
};

export const parseCHF = (formattedValue: string | number | null | undefined): number => {
  if (!formattedValue && formattedValue !== 0) return 0;

  // If it's already a number, return it
  if (typeof formattedValue === 'number') return formattedValue;

  let cleaned = formattedValue.toString();
  
  // Remove thousand separators (apostrophe in Swiss format, also spaces)
  cleaned = cleaned.replace(/['\s]/g, '');
  
  // Replace comma with dot for decimal (Swiss/German format uses comma as decimal separator)
  // But only if there's no dot already present (to handle mixed inputs)
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    cleaned = cleaned.replace(',', '.');
  } else if (cleaned.includes(',') && cleaned.includes('.')) {
    // If both are present, comma is likely the decimal separator
    // e.g., "1.234,56" -> remove dots (thousand sep) and replace comma with dot
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  }
  
  // Remove any remaining non-numeric characters except decimal point and minus sign
  cleaned = cleaned.replace(/[^\d.-]/g, '');
  
  // Remove all but the last decimal point
  cleaned = cleaned.replace(/\.(?=.*\.)/g, '');

  const parsed = parseFloat(cleaned);

  return isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100; // Round to 2 decimal places
};
