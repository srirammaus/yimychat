const KEY = 'yimychat.auth.user';

function read() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); }
  catch { return null; }
}

function makeUser(email) {
  const normalized = email.trim().toLowerCase();
  const name = normalized.split('@')[0].replace(/[._-]+/g, ' ');
  return { id: normalized, email: normalized, name, full_name: name.replace(/\b\w/g, (c) => c.toUpperCase()) };
}

export const localAuth = {
  me: async () => read(),
  login: async (email) => {
    if (!email?.trim()) throw new Error('Enter a valid email address.');
    const user = makeUser(email);
    localStorage.setItem(KEY, JSON.stringify(user));
    return user;
  },
  register: async (email) => localAuth.login(email),
  logout: () => localStorage.removeItem(KEY),
};
