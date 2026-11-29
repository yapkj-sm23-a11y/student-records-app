// Server-side input validation. Browser checks can be bypassed, so the server
// always re-checks every field before anything touches the database.
const FIELDS = ['name', 'address', 'city', 'state', 'email', 'phone'];

const NAME_RE = /^[\p{L}][\p{L}\s.'@\/-]*$/u; // allows "bin", "a/l", "@", hyphens, apostrophes
const PLACE_RE = /^[\p{L}][\p{L}\s.'-]*$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9\s-]+$/;

function clean(v) {
  return String(v ?? '').trim().replace(/\s+/g, ' ');
}

function validateStudent(body) {
  const data = {};
  for (const f of FIELDS) data[f] = clean(body[f]);
  data.email = data.email.toLowerCase();

  const errors = {};
  const len = (f, min, max, label) => {
    if (!data[f]) errors[f] = `${label} is required.`;
    else if (data[f].length < min) errors[f] = `${label} must be at least ${min} characters.`;
    else if (data[f].length > max) errors[f] = `${label} must be at most ${max} characters.`;
  };

  len('name', 2, 100, 'Name');
  if (!errors.name && !NAME_RE.test(data.name)) errors.name = 'Name can only contain letters, spaces and . \' - / @';

  len('address', 5, 255, 'Address');

  len('city', 2, 100, 'City');
  if (!errors.city && !PLACE_RE.test(data.city)) errors.city = 'City can only contain letters, spaces and . \' -';

  len('state', 2, 100, 'State');
  if (!errors.state && !PLACE_RE.test(data.state)) errors.state = 'State can only contain letters, spaces and . \' -';

  len('email', 5, 255, 'Email');
  if (!errors.email && !EMAIL_RE.test(data.email)) errors.email = 'Enter a valid email address, e.g. name@example.com';

  if (!data.phone) errors.phone = 'Phone is required.';
  else if (!PHONE_RE.test(data.phone)) errors.phone = 'Phone can only contain digits, spaces, - and a leading +';
  else {
    const digits = data.phone.replace(/\D/g, '').length;
    if (digits < 9 || digits > 15) errors.phone = 'Phone must have 9 to 15 digits.';
  }

  return { data, errors, ok: Object.keys(errors).length === 0 };
}

module.exports = { validateStudent, FIELDS };
