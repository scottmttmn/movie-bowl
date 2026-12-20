// Watch History opens on its list, a diary of one year: the newest year
// anything was watched in. A test whose history is dated relative to today,
// or on a fixed day, picks that day's year first rather than trusting the
// page to open there: three days ago is last year on January 1st.
export async function showWatchedYear(page, day) {
  const year = String(day).slice(0, 4);
  await page.getByTestId("watch-diary").waitFor();
  const picker = page.getByRole("combobox", { name: "Year watched" });
  if ((await picker.count()) === 0) return;
  if ((await picker.inputValue()) !== year) await picker.selectOption(year);
}

// The diary: months, and the movies in them newest first.
export function watchedList(page) {
  return page.getByTestId("watch-diary");
}

// The calendar is the other view, kept on the device once chosen. A phone
// has one button for it; a wide screen has both views side by side.
export async function showCalendar(page) {
  const phoneButton = page.getByRole("button", { name: "Calendar view" });
  if (await phoneButton.isVisible()) await phoneButton.click();
  else await page.getByRole("radio", { name: "Calendar" }).click();
}

// The calendar opens on this month; turns to the month of the day given.
export async function showWatchedMonth(page, day) {
  const [year, month] = String(day).split("-").map(Number);
  const label = new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const trigger = page.getByRole("button", { name: /, pick a month$/ });
  if ((await trigger.getAttribute("aria-label")) === `${label}, pick a month`) return;
  await trigger.click();
  await page.getByRole("dialog", { name: "Pick a month" }).getByRole("button", { name: new RegExp(`^${label}`) }).click();
  await page.getByRole("grid", { name: label }).waitFor();
}
