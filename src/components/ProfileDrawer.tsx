import Drawer from "@mui/material/Drawer";
import Box from "@mui/material/Box";
import Avatar from "@mui/material/Avatar";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import Typography from "@mui/material/Typography";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import IconButton from "@mui/material/IconButton";
import CloseIcon from "@mui/icons-material/Close";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import BookmarkBorderOutlinedIcon from "@mui/icons-material/BookmarkBorderOutlined";
import PeopleOutlineOutlinedIcon from "@mui/icons-material/PeopleOutlineOutlined";
import HelpOutlineOutlinedIcon from "@mui/icons-material/HelpOutlineOutlined";
import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import AddAPhotoIcon from "@mui/icons-material/AddAPhoto";
import DeleteIcon from "@mui/icons-material/Delete";
import ZoomInIcon from "@mui/icons-material/ZoomIn";
import keycloak from "../auth/Keycloak";
import React, { useEffect, useRef, useState } from "react";
import LanguageSwitch from "./LanguageSwitch";
import { useT } from "../i18n/useT";
import { useNavigate } from "react-router-dom";
import { useLanguageStore } from "../i18n/languageStore";
import type { MessageKey } from "../i18n/translations";
import { AVATAR_MAX_SIZE_MB, useUserProfileStore } from "../userProfileStore";

interface ProfileDrawerProps {
  open: boolean;
  onClose: () => void;
}

interface MenuItem {
  icon: React.ReactNode;
  label: string;
  path?: string;
  disabled?: boolean;
}

/** اندازهٔ آواتار در منو (پیکسل) */
const AVATAR_SIZE = 76;

/** دکمه‌های افزودن/حذف عکس، چسبیده به پایین آواتار */
const actionButtonSx = {
  width: 30,
  height: 30,
  color: "#fff",
  bgcolor: "rgba(0,0,0,.42)",
  border: "1px solid rgba(255,255,255,.45)",
  backdropFilter: "blur(2px)",
  "&:hover": { bgcolor: "rgba(0,0,0,.62)" },
  "&.Mui-disabled": { color: "rgba(255,255,255,.5)", borderColor: "rgba(255,255,255,.25)" },
} as const;

/**
 * وقتی پیش‌نمایش بزرگ باز می‌شود یک ورودی تاریخچه می‌سازیم تا دکمهٔ back مرورگر
 * (یا ژست back در موبایل) همان عکس را ببندد و به حالت قبل برگردد.
 */
const PREVIEW_HISTORY_STATE = { zcAvatarPreview: true };

function isPreviewHistoryState(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as { zcAvatarPreview?: boolean }).zcAvatarPreview === true
  );
}

export default function ProfileDrawer({ open, onClose }: ProfileDrawerProps) {
  const t = useT();
  const navigate = useNavigate();
  const locale = useLanguageStore((state) => state.locale);
  const username = keycloak.tokenParsed?.preferred_username ?? t("profile.user");

  const avatarUrl = useUserProfileStore((state) => state.avatarUrl);
  const profile = useUserProfileStore((state) => state.profile);
  const loading = useUserProfileStore((state) => state.loading);
  const saving = useUserProfileStore((state) => state.saving);
  const storeError = useUserProfileStore((state) => state.error);
  const load = useUserProfileStore((state) => state.load);
  const uploadAvatar = useUserProfileStore((state) => state.uploadAvatar);
  const removeAvatar = useUserProfileStore((state) => state.removeAvatar);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<MessageKey | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const shownError = fileError ?? storeError;

  // هر بار که منو باز می‌شود، پروفایل و آواتار تازه خوانده می‌شود.
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  // دکمهٔ back مرورگر پیش‌نمایش بزرگ را می‌بندد.
  useEffect(() => {
    if (!previewOpen) return;
    const handlePopState = () => setPreviewOpen(false);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [previewOpen]);

  const openFilePicker = () => {
    setFileError(null);
    fileInputRef.current?.click();
  };

  const openPreview = () => {
    if (previewOpen) return;
    window.history.pushState(PREVIEW_HISTORY_STATE, "");
    setPreviewOpen(true);
  };

  const closePreview = () => {
    setPreviewOpen(false);
    // ورودی تاریخچه‌ای که برای بازکردن ساختیم باید برداشته شود، وگرنه back بعدی گم می‌شود.
    if (isPreviewHistoryState(window.history.state)) window.history.back();
  };

  // کلیک روی عکس آن را بزرگ می‌کند؛ اگر عکسی نباشد مستقیم انتخاب فایل باز می‌شود.
  const handleAvatarClick = () => {
    if (avatarUrl) openPreview();
    else openFilePicker();
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // مقدار input پاک می‌شود تا انتخاب دوبارهٔ همان فایل هم رویداد change بدهد.
    event.target.value = "";
    if (!file) return;

    setFileError(null);
    if (!file.type.startsWith("image/") || file.size > AVATAR_MAX_SIZE_MB * 1024 * 1024) {
      setFileError("profile.avatarInvalidFile");
      return;
    }
    void uploadAvatar(file);
  };

  const handleClose = () => {
    closePreview();
    onClose();
  };

  const menuItems: MenuItem[] = [
    { icon: <SettingsOutlinedIcon />, label: t("profile.settings"), path: "/chat/settings" },
    // غیرفعال شده؛ برای فعال‌سازی دوباره فقط disabled رو بردار
    { icon: <BookmarkBorderOutlinedIcon />, label: t("profile.savedMessages"), disabled: true },
    { icon: <PeopleOutlineOutlinedIcon />, label: t("profile.DashboarTeacher"), path: "/chat/dashboard-teacher" },
    { icon: <HelpOutlineOutlinedIcon />, label: t("profile.help"), path: "/chat/help" },
  ];

  return (
      <Drawer
          anchor="left"
          open={open}
          onClose={handleClose}
          slotProps={{ paper: { sx: { width: 340, maxWidth: "85vw", bgcolor: "var(--bg)", borderInlineStart: "1px solid var(--line)" } } }}
      >
        <Box sx={{ position: "relative", flexShrink: 0, overflow: "hidden", px: 2.5, pt: 4, pb: 2.25, color: "#fff", background: "linear-gradient(145deg, var(--fill-strong), var(--fill-strongest))", "&::after": { content: '""', position: "absolute", width: 170, height: 170, borderRadius: "50%", border: "1px solid rgba(255,255,255,.12)", insetInlineEnd: -75, top: -90 } }}>
          <IconButton onClick={handleClose} aria-label={locale === "fa" ? "بستن" : "Close menu"} sx={{ position: "absolute", top: 10, insetInlineEnd: 8, color: "rgba(255,255,255,.75)", zIndex: 2, "&:hover": { color: "#fff", bgcolor: "rgba(255,255,255,.12)" } }}>
            <CloseIcon fontSize="small" />
          </IconButton>

          <Box
            className="zc-avatar-wrap"
            sx={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", width: "fit-content", mb: 1.25, zIndex: 1, "&:hover .zc-avatar-actions": { opacity: 1, pointerEvents: "auto" }, "&:focus-within .zc-avatar-actions": { opacity: 1, pointerEvents: "auto" } }}
          >
            <IconButton
              type="button"
              onClick={handleAvatarClick}
              disabled={saving}
              aria-label={avatarUrl ? t("profile.viewAvatar") : t("profile.changeAvatar")}
              sx={{ position: "relative", display: "flex", p: 0, borderRadius: "50%", "&:hover": { bgcolor: "transparent" }, "&:hover .zc-avatar-edit": { opacity: 1 }, "&.Mui-disabled": { bgcolor: "transparent" } }}
            >
              <Avatar
                src={avatarUrl ?? undefined}
                alt={username}
                sx={{ width: AVATAR_SIZE, height: AVATAR_SIZE, bgcolor: "var(--teal)", color: "var(--navy-strong)", fontSize: 30, fontWeight: 800, border: "2px solid rgba(255,255,255,.55)", boxShadow: "0 8px 20px rgba(0,0,0,.14)" }}
              >
                {username.charAt(0).toUpperCase()}
              </Avatar>
              {!saving && avatarUrl && (
                <Box className="zc-avatar-edit" sx={{ position: "absolute", inset: 0, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", bgcolor: "rgba(0,0,0,.45)", color: "#fff", opacity: 0, transition: "opacity .15s ease" }}>
                  <ZoomInIcon />
                </Box>
              )}
              {(saving || (loading && !avatarUrl)) && (
                <Box sx={{ position: "absolute", inset: 0, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", bgcolor: "rgba(0,0,0,.45)" }}>
                  <CircularProgress size={22} sx={{ color: "#fff" }} />
                </Box>
              )}
            </IconButton>

            <Box
              className="zc-avatar-actions"
              sx={{ display: "flex", alignItems: "center", gap: 0.5, mt: -1.5, opacity: 0, pointerEvents: "none", transition: "opacity .15s ease", "@media (hover: none)": { opacity: 1, pointerEvents: "auto" } }}
            >
              <IconButton type="button" size="small" onClick={openFilePicker} disabled={saving} aria-label={t("profile.changeAvatar")} sx={actionButtonSx}>
                <AddAPhotoIcon sx={{ fontSize: 17 }} />
              </IconButton>
              {profile?.avatar && (
                <IconButton type="button" size="small" onClick={() => void removeAvatar()} disabled={saving} aria-label={t("profile.removeAvatar")} sx={actionButtonSx}>
                  <DeleteIcon sx={{ fontSize: 17 }} />
                </IconButton>
              )}
            </Box>
          </Box>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleFileChange}
          />

          <Typography sx={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 17, lineHeight: 1.35 }}>{username}</Typography>
          <Typography sx={{ fontSize: 12.5, color: "rgba(255,255,255,.68)", mt: 0.25 }}>{username}</Typography>

          {saving && (
            <Typography sx={{ fontSize: 12, color: "rgba(255,255,255,.8)", mt: 0.5 }}>
              {t("profile.avatarUploading")}
            </Typography>
          )}

          {shownError && (
            <Typography role="alert" sx={{ fontSize: 12, color: "#ffd7d7", mt: 0.5 }}>
              {t(shownError)}
            </Typography>
          )}
        </Box>

        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0, mx: 1.5, mt: 1.5, px: 1.5, py: 1.25, borderRadius: 2, bgcolor: "var(--surface)", border: "1px solid var(--line)" }}>
          <Typography sx={{ fontSize: 13, fontWeight: 600, color: "var(--navy)" }}>{t("profile.language")}</Typography>
          <LanguageSwitch />
        </Box>

        <List sx={{ px: 1.5, py: 1.25 }}>
          {menuItems.map((item) => (
              <ListItemButton
                  key={item.label}
                  disabled={item.disabled}
                  onClick={() => {
                    if (item.disabled) return;
                    handleClose();
                    if (item.path) navigate(item.path);
                  }}
                  sx={{ py: 1.1, px: 1.25, mb: 0.5, borderRadius: 2, "&:hover": { bgcolor: "var(--teal-soft)" }, "&.Mui-disabled": { opacity: 0.45 } }}
              >
                <ListItemIcon sx={{ color: "var(--teal)", minWidth: 38 }}>{item.icon}</ListItemIcon>
                <ListItemText primary={item.label} slotProps={{ primary: { sx: { color: "var(--navy)", fontSize: 14, fontWeight: 600 } } }} />
              </ListItemButton>
          ))}
        </List>

        <List sx={{ px: 1.5, py: 1, mt: "auto" }}>
          <ListItemButton onClick={() => keycloak.logout({ redirectUri: window.location.origin + "/" })} sx={{ py: 1.1, px: 1.25, borderRadius: 2, color: "error.main", "&:hover": { bgcolor: "rgba(211,47,47,.08)" } }}>
            <ListItemIcon sx={{ color: "inherit", minWidth: 38 }}><LogoutOutlinedIcon /></ListItemIcon>
            <ListItemText primary={t("profile.logOut")} slotProps={{ primary: { sx: { color: "inherit", fontSize: 14, fontWeight: 600 } } }} />
          </ListItemButton>
        </List>

        <Dialog
          open={previewOpen}
          onClose={closePreview}
          maxWidth="sm"
          fullWidth
          slotProps={{
            paper: { sx: { bgcolor: "transparent", boxShadow: "none", overflow: "visible" } },
            backdrop: { sx: { bgcolor: "rgba(0,0,0,.72)" } },
          }}
        >
          {avatarUrl && (
            <Box
              component="img"
              src={avatarUrl}
              alt={username}
              onClick={closePreview}
              sx={{ display: "block", width: "100%", maxHeight: "78vh", objectFit: "contain", borderRadius: 3, bgcolor: "var(--surface)", boxShadow: "0 20px 60px rgba(0,0,0,.45)", cursor: "zoom-out" }}
            />
          )}
        </Dialog>
      </Drawer>
  );
}
