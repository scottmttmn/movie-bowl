// Watch History is a calendar paged a month at a time, opening on this month.
// A test whose history is dated relative to today, or on a fixed day, turns to
// that month first rather than trusting the calendar to open there: three days
// ago is last month on the 1st.
export async function showWatchedMonth(page, day) {
  const [year, month] = String(day).split("-").map(Number);
  const label = new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const trigger = page.getByRole("button", { name: /, pick a month$/ });
  if ((await trigger.getAttribute("aria-label")) === `${label}, pick a month`) return;
  await trigger.click();
  await page.getByRole("dialog", { name: "Pick a month" }).getByRole("button", { name: new RegExp(`^${label}`) }).click();
  await page.getByRole("grid", { name: label }).waitFor();
}

// The list of the month's movies beside the calendar, by title.
export function watchedList(page) {
  return page.getByRole("list", { name: "Watched this month" });
}
