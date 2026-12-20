export interface UserProfile {
  username: string;
  firstName: string;
  lastname: string;
  displayName: string | null;
  /** شناسهٔ فایل آواتار در سرویس ضمیمه‌ها؛ null یعنی آواتاری تنظیم نشده است. */
  avatar?: string | null;
}
