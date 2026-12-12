/** Same arithmetic as the API's Pricing class: whole paise, prices include 18% GST. */
export const GST_PERCENT = 18;

/** The hourly rate pro rata for `minutes`, rounded up to a whole rupee. */
export function amountFor(paisePerHour: number, minutes: number): number {
  return Math.ceil((paisePerHour * minutes) / 6000) * 100;
}

/** The GST inside a GST-inclusive total, rounded to the nearest paisa. */
export function gstIn(totalPaise: number): number {
  return Math.round((totalPaise * GST_PERCENT) / (100 + GST_PERCENT));
}
