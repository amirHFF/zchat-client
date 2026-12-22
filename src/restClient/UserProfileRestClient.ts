import keycloak from "../auth/Keycloak";
import type { UserProfile } from "../model/UserProfile";

/** آدرس پایهٔ سرویس پروفایل؛ از فایل env خوانده می‌شود (VITE_API_URL). */
const apiBaseUrl = (import.meta.env.VITE_API_ORCHESTRATOR_URL ?? "").replace(/\/+$/, "");

/**
 * نام فیلد فایل در درخواست multipart سرویس addAvatar.
 * در بک‌اند (profile-controller#addAvatar) این فیلد «audio» نام دارد؛ تغییرش آپلود را ۴۰۰ می‌کند.
 */
const AVATAR_FILE_PART = "audio";

/** پاسخ سرویس پروفایل (ProfileSearchResponseDto). */
export interface ProfileResponseDto {
  username: string;
  firstName?: string;
  lastname?: string;
  displayName?: string | null;
  /** شناسهٔ فایل آواتار در سرویس ضمیمه‌ها؛ خالی/نال یعنی آواتاری تنظیم نشده است. */
  avatar?: string | null;
}

function requireBaseUrl(): string {
  if (!apiBaseUrl) throw new Error("VITE_API_URL is not configured");
  return apiBaseUrl;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    Accept: "*/*",
    ...(keycloak.token ? { Authorization: `Bearer ${keycloak.token}` } : {}),
    ...extra,
  };
}

function toUserProfile(dto: ProfileResponseDto): UserProfile {
  return {
    username: dto.username,
    firstName: dto.firstName ?? "",
    lastname: dto.lastname ?? "",
    displayName: dto.displayName ?? null,
    avatar: dto.avatar ?? null,
  };
}

export class UserProfileRestClient {
  /** GET /profiles/{username} — اطلاعات پروفایل یک کاربر. */
  static async getByUsername(username: string): Promise<UserProfile> {
    const response = await fetch(
      `${requireBaseUrl()}/profiles/${encodeURIComponent(username)}`,
      { method: "GET", headers: authHeaders() },
    );
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    const dto: ProfileResponseDto = await response.json();
    return toUserProfile(dto);
  }

  /**
   * PATCH /profiles/avatar/add — آپلود تصویر آواتار (multipart/form-data).
   * Content-Type عمداً ست نمی‌شود تا مرورگر خودش boundary را بسازد.
   */
  static async addAvatar(file: File): Promise<UserProfile> {
    const formData = new FormData();
    formData.append(AVATAR_FILE_PART, file, file.name);

    const response = await fetch(`${requireBaseUrl()}/profiles/avatar/add`, {
      method: "PATCH",
      headers: authHeaders(),
      body: formData,
    });
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    const dto: ProfileResponseDto = await response.json();
    return toUserProfile(dto);
  }

  /** DELETE /profiles/avatar/remove — حذف آواتار کاربر جاری. */
  static async removeAvatar(): Promise<boolean> {
    const response = await fetch(`${requireBaseUrl()}/profiles/avatar/remove`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    return (await response.json()) === true;
  }

  /**
   * آدرس محتوای آواتار: /attachments/{id}/content
   * (فیلد avatar در پروفایل، شناسهٔ فایل در سرویس ضمیمه‌هاست.)
   */
  static avatarContentUrl(avatarId: string): string {
    return `${requireBaseUrl()}/attachments/${encodeURIComponent(avatarId)}/content`;
  }

  /**
   * تصویر آواتار را با هدر Authorization می‌گیرد و object URL برمی‌گرداند.
   * تگ <img> هدر Authorization نمی‌فرستد و این سرویس خارج از localhost با ۴۰۱ جواب می‌دهد،
   * پس تصویر باید با fetch گرفته شود. revokeObjectURL به‌عهدهٔ فراخوان است.
   */
  static async fetchAvatarObjectUrl(avatarId: string): Promise<string> {
    const response = await fetch(
      UserProfileRestClient.avatarContentUrl(avatarId),
      { method: "GET", headers: authHeaders() },
    );
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  }
}
