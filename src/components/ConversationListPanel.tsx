import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material";
import {
  Avatar,
  Conversation,
  ConversationList,
  Search,
  Sidebar,
} from "@chatscope/chat-ui-kit-react";
import { useT } from "../i18n/useT";
import "./ConversationListPanel.css";
import UserAvatar from "./UserAvatar";
import keycloak from "../auth/Keycloak";
import ProfileDrawer from "./ProfileDrawer";
import LanguageSwitch from "./LanguageSwitch";
import AddIcon from "@mui/icons-material/Add";
import MenuIcon from "@mui/icons-material/Menu";
import { XmppClient } from "../xmpp/XmppClient";
import IconButton from "@mui/material/IconButton";
import { useChatStore } from "../chatStore/ChatStore";
import { useLocation, useNavigate } from "react-router-dom";
import type { NewConversationTab } from "./NewConversation";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatConversationTime } from "../utils/formatTimestamp";
import { enterMobileChatHistory } from "../utils/mobileChatHistory";
import type { ConversationModel } from "../model/ConversationModel";
import { getBotId, isBotConversation } from "../utils/botConversation";
import SmartToyOutlinedIcon from "@mui/icons-material/SmartToyOutlined";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import { toBareJid, usePresenceStore } from "../chatStore/PresenceStore.ts";
import KeyboardArrowRightIcon from "@mui/icons-material/KeyboardArrowRight";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { OrchestratorRestClient } from "../restClient/OrchestratorRestClient";
import PersonAddAltOutlinedIcon from "@mui/icons-material/PersonAddAltOutlined";

// module-level: survives StrictMode remount (useRef does not)
let conversationsFetchStarted = false;

interface ConversationListPanelProps {
  /** Opens the "new conversation" dialog on the given tab (0 = user, 1 = bot). */
  onNewConversation: (tab: NewConversationTab) => void;
  /** Parent hash of a bot that was just added; the panel asks for its first chat. */
  newChatForBot?: string | null;
  onNewChatForBotHandled?: () => void;
}

export default function ConversationListPanel({
  onNewConversation,
  newChatForBot,
  onNewChatForBotHandled,
}: ConversationListPanelProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();

  const conversations = useChatStore((state) => state.conversations);
  const setConversations = useChatStore((state) => state.setConversations);
  const setSelectedConversation = useChatStore(
    (state) => state.setSelectedConversation,
  );
  const selectedConversation = useChatStore(
    (state) => state.selectedConversation,
  );
  const setMessages = useChatStore((state) => state.setMessages);
  const subConversations = useChatStore((state) => state.subConversations);
  const setSubConversations = useChatStore(
    (state) => state.setSubConversations,
  );
  const addSubConversationToStore = useChatStore(
    (state) => state.addSubConversation,
  );
  const [expandedCategories, setExpandedCategories] = useState({
    bots: true,
    users: true,
  });
  const [drilldownBot, setDrilldownBot] = useState<ConversationModel | null>(null);
  const [openingBotHash, setOpeningBotHash] = useState<string | null>(null);
  const openingBotHashesRef = useRef(new Set<string>());
  const openRequestIdRef = useRef(0);
  const createdEmptySubConversationsRef = useRef(
    new Map<string, ConversationModel>(),
  );
  const [creatingFor, setCreatingFor] = useState<string | null>(null);
  const [subConversationParent, setSubConversationParent] = useState<
    string | null
  >(null);
  const [subConversationTitle, setSubConversationTitle] = useState("");
  const normalizedQuery = searchQuery.trim().toLocaleLowerCase();
  const matchesSearch = (conversation: ConversationModel) =>
    !normalizedQuery ||
    [conversation.title, conversation.targetJid, conversation.lastMessage].some(
      (value) => value?.toLocaleLowerCase().includes(normalizedQuery),
    );
  const botConversations = conversations.filter(
    (conversation) =>
      isBotConversation(conversation) && matchesSearch(conversation),
  );
  const userConversations = conversations
    .filter((conversation) => !isBotConversation(conversation))
    .filter(matchesSearch);
  const drilldownSubConversations = drilldownBot
    ? (subConversations[drilldownBot.hash] ?? []).filter(matchesSearch)
    : [];

  const onlineMap = usePresenceStore((s) => s.online);
  const setPresence = usePresenceStore((s) => s.setPresence);

  const userJidsKey = useMemo(
    () =>
      conversations
        // .filter((c) => !isBotConversation(c) && c.targetJid)
        .map((c) => toBareJid(c.targetJid))
        .sort()
        .join(","),
    [conversations],
  );

  useEffect(() => {
    if (!userJidsKey) return;
    return XmppClient.getInstance().addPresenceListener(
      userJidsKey.split(","),
      setPresence,
    );
  }, [userJidsKey, setPresence]);

  const isOnline = (jid: string) => Boolean(onlineMap[toBareJid(jid)]);

  const isActive = (conversation: ConversationModel) => {
    if (!selectedConversation) return false;

    // اگر هر دو hash دارند، فقط با hash مقایسه کن
    if (selectedConversation.hash && conversation.hash) {
      return selectedConversation.hash === conversation.hash;
    }

    // در غیر این صورت (گفت‌وگوی جدید بدون hash) با targetJid
    return (
      !selectedConversation.hash &&
      !conversation.hash &&
      selectedConversation.targetJid === conversation.targetJid
    );
  };
  useEffect(() => {
    const loadConversations = async () => {
      if (conversationsFetchStarted) return;

      const username = keycloak.tokenParsed?.preferred_username;
      if (!username) return;

      conversationsFetchStarted = true; // lock before await

      const fetched = await OrchestratorRestClient.fetchConversations(username);

      if (fetched !== undefined) {
        setConversations(fetched);
      }
    };

    loadConversations();
  }, [setConversations]);

  const setMobileView = useChatStore((state) => state.setMobileView);
  const selectSubConversation = async (
    conversation: ConversationModel,
    loadMessages: boolean,
  ) => {
    enterMobileChatHistory(
      navigate,
      location.pathname,
      location.search,
      location.hash,
      location.state,
    );
    const selected = {
      ...conversation,
      targetJid: getBotId(conversation) ?? conversation.targetJid,
    };
    setSelectedConversation(selected);
    setMessages([]);
    setMobileView("chat");
    if (!loadMessages || !conversation.hash) return;
    const messages = await OrchestratorRestClient.loadConversationMessages(
      conversation.hash,
    );
    if (
      useChatStore.getState().selectedConversation?.hash === conversation.hash
    )
      setMessages(messages);
  };

  const openBot = async (
    conversation: ConversationModel,
    createWhenEmpty = true,
  ) => {
    const parentHash = conversation.hash;
    if (!parentHash || openingBotHashesRef.current.has(parentHash)) return;

    const requestId = ++openRequestIdRef.current;
    openingBotHashesRef.current.add(parentHash);
    setOpeningBotHash(parentHash);
    try {
      let items = await OrchestratorRestClient.fetchSubConversations(parentHash);
      if (requestId !== openRequestIdRef.current) return;

      if (!items.length && createWhenEmpty) {
        let created = createdEmptySubConversationsRef.current.get(parentHash);
        if (!created) {
          created = await OrchestratorRestClient.addSubConversation(
            parentHash,
            t("sidebar.newChat"),
          );
          createdEmptySubConversationsRef.current.set(parentHash, created);
          setSubConversations(parentHash, [created]);
        }
        if (requestId !== openRequestIdRef.current) return;
        const refreshedItems = await OrchestratorRestClient.fetchSubConversations(parentHash);
        if (requestId !== openRequestIdRef.current) return;
        items = refreshedItems.length ? refreshedItems : [created];
      }

      setSubConversations(parentHash, items);
      setDrilldownBot(conversation);
      if (items[0]) void selectSubConversation(items[0], true);
    } catch (error) {
      if (requestId === openRequestIdRef.current) {
        console.error("Error opening bot conversations:", error);
        window.alert(String(error));
      }
    } finally {
      openingBotHashesRef.current.delete(parentHash);
      if (requestId === openRequestIdRef.current) setOpeningBotHash(null);
    }
  };

  const returnToBotList = () => {
    openRequestIdRef.current += 1;
    setOpeningBotHash(null);
    setDrilldownBot(null);
  };

  const createSubConversation = async (
    parentHash: string,
    rawTitle: string,
  ) => {
    const title = rawTitle.trim();
    if (!title) return;
    setSubConversationParent(null);
    setSubConversationTitle("");
    setCreatingFor(parentHash);
    try {
      const item = await OrchestratorRestClient.addSubConversation(
        parentHash,
        title,
      );
      addSubConversationToStore(parentHash, item);
      await selectSubConversation(item, false);
    } catch (error) {
      console.error("Error creating sub-conversation:", error);
      window.alert(String(error));
    } finally {
      setCreatingFor(null);
    }
  };

  const openSubConversationDialog = (parentHash: string) => {
    setSubConversationTitle("");
    setSubConversationParent(parentHash);
  };

  // A bot was just added: show it and ask for a new chat with the same
  // "New chat" flow, so messages are saved in that chat.
  useEffect(() => {
    if (!newChatForBot) return;
    const parentHash = newChatForBot;
    onNewChatForBotHandled?.();
    void (async () => {
      setExpandedCategories((state) => ({ ...state, bots: true }));
      const parent = useChatStore
        .getState()
        .conversations.find((c) => c.hash === parentHash);
      // Load the bot's chats before opening the existing title dialog. This
      // flow is user initiated and must not auto-create a second chat.
      if (parent) await openBot(parent, false);
      openSubConversationDialog(parentHash);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newChatForBot]);

  const handleSelect = async (conversation: ConversationModel) => {
    enterMobileChatHistory(
      navigate,
      location.pathname,
      location.search,
      location.hash,
      location.state,
    );
    setSelectedConversation(conversation);
    setMessages([]);
    setMobileView("chat");

    if (!conversation.hash) {
      console.error(
        "Cannot load messages: conversation.hash is empty",
        conversation,
      );
      return;
    }

    const messages = await OrchestratorRestClient.loadConversationMessages(
      conversation.hash,
    );

    // Ignore stale response if user already clicked another conversation
    if (
      useChatStore.getState().selectedConversation?.hash === conversation.hash
    ) {
      setMessages(messages);
    }
  };

  const renderBotConversation = (conversation: ConversationModel) => (
    <Conversation
      key={conversation.hash || conversation.targetJid}
      className="bot-conversation"
      name={
        <>
          <span className="bot-conversation-name">
            {conversation.title || conversation.targetJid}
          </span>
          <span className="bot-expand-icon" aria-hidden="true">
            {openingBotHash === conversation.hash ? (
              <span className="bot-open-loading" />
            ) : (
              <KeyboardArrowRightIcon
                className="bot-expand-icon__right"
                fontSize="small"
              />
            )}
          </span>
        </>
      }
      info={
        <span className="bot-conversation-count">
          <span className="bot-conversation-count__icon" aria-hidden="true" />
          {openingBotHash === conversation.hash
            ? t("sidebar.loadingChats")
            : Object.prototype.hasOwnProperty.call(
                  subConversations,
                  conversation.hash,
                ) && subConversations[conversation.hash].length > 0
              ? t("sidebar.conversationCount", {
                  count: subConversations[conversation.hash].length,
                })
              : t("sidebar.conversationsLabel")}
        </span>
      }
      active={Boolean(drilldownBot?.hash === conversation.hash)}
      onClick={() => void openBot(conversation)}
    >
      <UserAvatar
        as={Avatar}
        variant="bot"
        name={conversation.title}
        online={isOnline(conversation.targetJid)}
      />
    </Conversation>
  );

  const renderUserConversation = (conversation: ConversationModel) => (
    <Conversation
      key={conversation.hash || conversation.targetJid}
      name={conversation.title || conversation.targetJid}
      info={conversation.lastMessage || t("sidebar.noMessages")}
      lastActivityTime={formatConversationTime(conversation.lastMessageTime)}
      active={isActive(conversation)}
      onClick={() => void handleSelect(conversation)}
    >
      <UserAvatar
        as={Avatar}
        name={conversation.title || conversation.targetJid}
        online={isOnline(conversation.targetJid)}
      />
    </Conversation>
  );

  return (
    <Sidebar position="left" className="conversation-sidebar">
      <div className="sidebar-header">
        <IconButton
          onClick={() => setProfileOpen(true)}
          sx={{ color: "var(--navy)" }}
        >
          <MenuIcon />
        </IconButton>

        {/* <div className="mark" aria-label="Simorq">
          <span className="mark-monogram">S</span>
        </div> */}
        <div className="mark" aria-label="Simorq">
          <img className="sidebar-brand-icon" src="/simorgh-pwa.svg" alt="" />
        </div>
        <div className="title">{t("brand.name")}</div>
        <LanguageSwitch className="sidebar-lang-switch" />
        <span className="app-version">v{_APP_VERSION_}</span>
      </div>

      <ProfileDrawer open={profileOpen} onClose={() => setProfileOpen(false)} />

      <Search
        placeholder={t("sidebar.search")}
        value={searchQuery}
        onChange={setSearchQuery}
      />

      <ConversationList>
        {drilldownBot ? (
          <>
            <div className="bot-drilldown-header">
              <IconButton
                size="small"
                aria-label={t("sidebar.back")}
                title={t("sidebar.back")}
                onClick={returnToBotList}
              >
                <ArrowBackIcon fontSize="small" />
              </IconButton>
              <span className="bot-drilldown-title">
                {drilldownBot.title || drilldownBot.targetJid}
              </span>
            </div>
            <div className="bot-drilldown-list">
              <button
                className="bot-sub-create"
                disabled={creatingFor === drilldownBot.hash}
                onClick={() => openSubConversationDialog(drilldownBot.hash)}
              >
                <AddIcon fontSize="small" /> {t("sidebar.newChat")}
              </button>
              {drilldownSubConversations.length ? (
                drilldownSubConversations.map((sub) => (
                    <button
                      key={sub.hash}
                      className={`bot-sub-item${selectedConversation?.hash === sub.hash ? " active" : ""}`}
                      onClick={() => void selectSubConversation(sub, true)}
                    >
                      <span className="bot-sub-title">
                        {sub.title || t("sidebar.newChat")}
                      </span>
                      <span className="bot-sub-message">
                        {(sub.lastMessage || "")
                          .replaceAll("#", "")
                          .replaceAll("*", "")
                          .replaceAll("_", "")
                          .replaceAll("`", "")
                          .replaceAll("~", "")
                          .replaceAll(">", "")
                          .replaceAll("[", "")
                          .replaceAll("]", "")
                          .replaceAll("(", "")
                          .replaceAll(")", "")
                          .replaceAll("!", "")
                          .replaceAll("|", "")
                          .replace(/\s+/g, " ")
                          .trim() || t("sidebar.noMessages")}
                      </span>
                    </button>
                  ))
              ) : (
                <div className="bot-sub-empty">
                  {normalizedQuery
                    ? t("sidebar.noSearchResults")
                    : t("sidebar.noSubConversations")}
                </div>
              )}
            </div>
          </>
        ) : (
          <>
        <section className="conversation-category">
          <button
            type="button"
            className="conversation-category-toggle"
            aria-expanded={expandedCategories.bots}
            onClick={() =>
              setExpandedCategories((state) => ({
                ...state,
                bots: !state.bots,
              }))
            }
          >
            {expandedCategories.bots ? (
              <KeyboardArrowDownIcon fontSize="small" />
            ) : (
              <KeyboardArrowRightIcon
                className="conversation-category-chevron-right"
                fontSize="small"
              />
            )}
            <span>{t("sidebar.bots")}</span>
            <span className="conversation-category-count">
              {botConversations.length}
            </span>
          </button>
          {expandedCategories.bots && (
            <div className="conversation-category-items">
              {botConversations.length ? (
                botConversations.map(renderBotConversation)
              ) : normalizedQuery ? (
                <div className="conversation-category-empty">
                  {t("sidebar.noSearchResults")}
                </div>
              ) : (
                <div className="conversation-category-empty">
                  {t("sidebar.noConversations")}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="conversation-category">
          <button
            type="button"
            className="conversation-category-toggle"
            aria-expanded={expandedCategories.users}
            onClick={() =>
              setExpandedCategories((state) => ({
                ...state,
                users: !state.users,
              }))
            }
          >
            {expandedCategories.users ? (
              <KeyboardArrowDownIcon fontSize="small" />
            ) : (
              <KeyboardArrowRightIcon
                className="conversation-category-chevron-right"
                fontSize="small"
              />
            )}
            <span>{t("sidebar.otherUsers")}</span>
            <span className="conversation-category-count">
              {userConversations.length}
            </span>
          </button>
          {expandedCategories.users && (
            <div className="conversation-category-items">
              {userConversations.length ? (
                userConversations.map(renderUserConversation)
              ) : normalizedQuery ? (
                <div className="conversation-category-empty">
                  {t("sidebar.noSearchResults")}
                </div>
              ) : (
                <div className="conversation-category-empty">
                  {t("sidebar.noConversations")}
                </div>
              )}
            </div>
          )}
        </section>
          </>
        )}
      </ConversationList>

      <div className="sidebar-footer">
        <button
          type="button"
          className="sidebar-footer-action"
          onClick={() => onNewConversation(0)}
        >
          <PersonAddAltOutlinedIcon fontSize="small" aria-hidden="true" />
          <span>{t("newConversation.tabConversation")}</span>
        </button>
        <button
          type="button"
          className="sidebar-footer-action sidebar-footer-action--primary"
          onClick={() => onNewConversation(1)}
        >
          <SmartToyOutlinedIcon fontSize="small" aria-hidden="true" />
          <span>{t("newConversation.tabBot")}</span>
        </button>
      </div>
      <Dialog
        open={subConversationParent !== null}
        onClose={() => {
          setSubConversationParent(null);
          setSubConversationTitle("");
        }}
        maxWidth="xs"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: "18px" } } }}
      >
        <DialogTitle
          sx={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            color: "var(--navy)",
          }}
        >
          {t("sidebar.enterChatTitle")}
        </DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            value={subConversationTitle}
            onChange={(event) => setSubConversationTitle(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                subConversationTitle.trim() &&
                subConversationParent
              ) {
                event.preventDefault();
                void createSubConversation(
                  subConversationParent,
                  subConversationTitle,
                );
              }
            }}
            sx={{
              mt: 1,
              "& .MuiInputBase-root": { fontFamily: "var(--font-body)" },
            }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => {
              setSubConversationParent(null);
              setSubConversationTitle("");
            }}
            sx={{
              fontFamily: "var(--font-body)",
              color: "var(--text-secondary)",
            }}
          >
            {t("newConversation.cancel")}
          </Button>
          <Button
            variant="contained"
            disabled={!subConversationTitle.trim()}
            onClick={() =>
              subConversationParent &&
              void createSubConversation(
                subConversationParent,
                subConversationTitle,
              )
            }
            sx={{
              fontFamily: "var(--font-body)",
              fontWeight: 700,
              borderRadius: "10px",
              bgcolor: "var(--teal)",
              "&:hover": { bgcolor: "var(--teal)" },
            }}
          >
            {t("newConversation.add")}
          </Button>
        </DialogActions>
      </Dialog>
    </Sidebar>
  );
}
