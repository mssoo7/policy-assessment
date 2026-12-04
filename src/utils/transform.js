export const cleanText = (value) => (value == null ? '' : String(value).trim());

const optionalText = (value) => cleanText(value) || undefined;

function toUtcDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  const isRealDate = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isRealDate ? date : undefined;
}

// Sheet dates have no time, so they are saved as UTC midnight (same day in every time zone).
export function toDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value;
  const text = cleanText(value);
  if (!text) return undefined;

  const usFormat = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text); // MM/DD/YYYY
  if (usFormat) return toUtcDate(+usFormat[3], +usFormat[1], +usFormat[2]);

  const isoFormat = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text); // YYYY-MM-DD
  if (isoFormat) return toUtcDate(+isoFormat[1], +isoFormat[2], +isoFormat[3]);

  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function toNumber(value) {
  const text = cleanText(value);
  if (!text) return undefined;
  const number = Number(text);
  return Number.isNaN(number) ? undefined : number;
}

// Same email is used by different people in the sheet, so a user = email + first name.
export const getUserKey = (email, firstName) => `${cleanText(email).toLowerCase()}|${cleanText(firstName)}`;

export function mapSheetRow(row) {
  const firstName = cleanText(row.firstname);
  const email = cleanText(row.email).toLowerCase();

  return {
    agentName: cleanText(row.agent),
    categoryName: cleanText(row.category_name),
    companyName: cleanText(row.company_name),
    accountName: cleanText(row.account_name),
    userKey: getUserKey(email, firstName),
    user: {
      firstName,
      email: email || undefined,
      dob: toDate(row.dob),
      address: optionalText(row.address),
      phone: optionalText(row.phone),
      state: optionalText(row.state),
      zipCode: optionalText(row.zip),
      gender: optionalText(row.gender),
      userType: optionalText(row.userType),
    },
    policy: {
      policyNumber: cleanText(row.policy_number),
      policyStartDate: toDate(row.policy_start_date),
      policyEndDate: toDate(row.policy_end_date),
      premiumAmount: toNumber(row.premium_amount),
      policyType: optionalText(row.policy_type),
      policyMode: toNumber(row.policy_mode),
    },
  };
}

export function findMissingFields(item) {
  const missing = [];
  if (!item.policy.policyNumber) missing.push('policy_number');
  if (!item.user.firstName) missing.push('firstname');
  if (!item.categoryName) missing.push('category_name');
  if (!item.companyName) missing.push('company_name');
  return missing;
}
