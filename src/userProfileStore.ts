import { create } from "zustand";
import keycloak from "./auth/Keycloak";
import type { MessageKey } from "./i18n/translations";
import type { UserProfile } from "./model/UserProfile";
import { UserProfileRestClient } from "./restClient/UserProfileRestClient";

/** حداکثر حجم مجاز فایل آواتار (مگابایت). */
export const AVATAR_MAX_SIZE_MB = 5;

interface UserProfileState {
  profile: UserProfile | null;
  /**
   * object URL تصویر آواتار. تصویر با هدر Authorization گرفته می‌شود، پس آدرس مستقیم
   * نمی‌تواند در تگ <img> استفاده شود.
   */
  avatarUrl: string | null;
  loading: boolean;
  saving: boolean;
  error: MessageKey | null;
  load: () => Promise<void>;
  uploadAvatar: (file: File) => Promise<void>;
  removeAvatar: () => Promise<void>;
}

function revokeAvatarUrl(url: string | null) {
  if (url) URL.revokeObjectURL(url);
}

async function resolveAvatarUrl(profile: UserProfile | null): Promise<string | null> {
  if (!profile?.avatar) return null;
  try {
    return await UserProfileRestClient.fetchAvatarObjectUrl(profile.avatar);
  } catch (error) {
    // پروفایل معتبر است؛ فقط تصویرش لود نشد. نمایش حرف اول نام ادامه پیدا می‌کند.
    console.error("Failed to load avatar image:", error);
    return null;
  }
}

// پاسخ درخواست‌های قدیمی نباید وضعیت جدید را بازنویسی کند (StrictMode/بازگشایی سریع منو).
let loadToken = 0;

export const useUserProfileStore = create<UserProfileState>((set, get) => ({
  profile: null,
  avatarUrl: null,
  loading: false,
  saving: false,
  error: null,

  load: async () => {
    const username = keycloak.tokenParsed?.preferred_username;
    if (!username) return;

    const token = ++loadToken;
    set({ loading: true, error: null });
    try {
      const profile = await UserProfileRestClient.getByUsername(username);
      const avatarUrl = await resolveAvatarUrl(profile);
      if (token !== loadToken) {
        revokeAvatarUrl(avatarUrl);
        return;
      }
      revokeAvatarUrl(get().avatarUrl);
      set({ profile, avatarUrl, loading: false });
    } catch (error) {
      console.error("Failed to load user profile:", error);
      if (token !== loadToken) return;
      set({ loading: false, error: "profile.avatarLoadError" });
    }
  },

  uploadAvatar: async (file) => {
    // هر load در حال اجرا باید بی‌اعتبار شود؛ وگرنه نتیجهٔ آپلود با پروفایل قدیمی بازنویسی می‌شود.
    loadToken++;
    set({ saving: true, error: null });
    try {
      const profile = await UserProfileRestClient.addAvatar(file);
      const avatarUrl = await resolveAvatarUrl(profile);
      revokeAvatarUrl(get().avatarUrl);
      set({ profile, avatarUrl, saving: false });
    } catch (error) {
      console.error("Failed to upload avatar:", error);
      set({ saving: false, error: "profile.avatarUploadError" });
    }
  },

  removeAvatar: async () => {
    loadToken++;
    set({ saving: true, error: null });
    try {
      const removed = await UserProfileRestClient.removeAvatar();
      if (!removed) throw new Error("Avatar removal was rejected by the service");
      revokeAvatarUrl(get().avatarUrl);
      set((state) => ({
        avatarUrl: null,
        saving: false,
        profile: state.profile ? { ...state.profile, avatar: null } : null,
      }));
    } catch (error) {
      console.error("Failed to remove avatar:", error);
      set({ saving: false, error: "profile.avatarRemoveError" });
    }
  },
}));
