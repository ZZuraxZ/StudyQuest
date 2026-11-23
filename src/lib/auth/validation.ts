export function validateCredentials(
  email: unknown,
  password: unknown,
  register: boolean,
) {
  if (
    typeof email !== "string" ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  ) {
    return "Введи корректный email.";
  }
  if (
    typeof password !== "string" ||
    password.length > 128 ||
    password.length < (register ? 8 : 1)
  ) {
    return register
      ? "Пароль должен содержать от 8 до 128 символов."
      : "Введи пароль длиной до 128 символов.";
  }
  return null;
}
