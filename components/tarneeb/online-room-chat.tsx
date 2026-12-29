import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useOnlineLobby } from "@/lib/tarneeb/online-lobby-context";
import { APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

const ONLINE_CHAT_MAX_LENGTH = 160;

const QUICK_EMOTES: readonly { id: string; label: string }[] = [
  { id: "👋", label: "تحية" },
  { id: "👏", label: "تصفيق" },
  { id: "🔥", label: "حماس" },
  { id: "😂", label: "ضحك" },
  { id: "☕", label: "قهوة" },
  { id: "🤝", label: "تعاون" },
  { id: "😅", label: "عذرًا" },
];

export interface OnlineRoomChatProps {
  maxListHeight?: number;
}

export function OnlineRoomChat({ maxListHeight = 148 }: OnlineRoomChatProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;

  const { chatMessages, mySeat, sendChat, roomStatus } = useOnlineLobby();
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<ScrollView | null>(null);
  const canSend = roomStatus === "open";

  useEffect(() => {
    if (chatMessages.length > 0) {
      scrollRef.current?.scrollToEnd({ animated: true });
    }
  }, [chatMessages.length]);

  const handleSendText = useCallback(() => {
    const clean = draft.trim();
    if (!clean || !canSend) return;
    sendChat(clean.slice(0, ONLINE_CHAT_MAX_LENGTH));
    setDraft("");
  }, [canSend, draft, sendChat]);

  const handleQuickEmote = useCallback(
    (emoteId: string) => {
      if (!canSend) return;
      sendChat(undefined, emoteId);
    },
    [canSend, sendChat],
  );

  const cardSurfaceStyle = {
    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.cardSurfaceSubtle,
    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
    borderWidth: isTactile ? 1.5 : 1,
    borderBottomWidth: isTactile ? 3 : 1,
  };

  return (
    <View style={[styles.root, cardSurfaceStyle]}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: appTheme.colors.cream }]}>دردشة الطاولة</Text>
        <Text style={[styles.countHint, { color: appTheme.colors.mint }]}>
          {chatMessages.length > 0 ? `${chatMessages.length} رسالة` : "قبل الانطلاق"}
        </Text>
      </View>

      <View
        style={[
          styles.messagesBox,
          {
            maxHeight: maxListHeight,
            backgroundColor: appTheme.surfaces.pillSurface,
            borderColor: appTheme.surfaces.divider,
          },
        ]}
      >
        {chatMessages.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>
              ابدأ المحادثة مع الجالسين على الطاولة
            </Text>
          </View>
        ) : (
          <ScrollView
            ref={scrollRef}
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.messagesList}
          >
            {chatMessages.slice(-25).map((msg) => {
              const isMe = mySeat !== null && msg.seat === mySeat;
              return (
                <View
                  key={msg.id}
                  style={[
                    styles.messageRow,
                    {
                      backgroundColor: isMe
                        ? appTheme.surfaces.accentSoft
                        : appTheme.surfaces.cardSurfaceElevated,
                      borderColor: isMe ? appTheme.surfaces.accentBorder : appTheme.surfaces.divider,
                    },
                  ]}
                >
                  <View style={styles.messageHeader}>
                    <Text
                      style={[
                        styles.senderName,
                        { color: isMe ? accentText : appTheme.colors.gold },
                      ]}
                      numberOfLines={1}
                    >
                      {isMe ? `${msg.senderName} (أنت)` : msg.senderName}
                    </Text>
                  </View>
                  <Text style={[styles.messageBody, { color: appTheme.colors.cream }]}>
                    {msg.emoteId && msg.text
                      ? `${msg.emoteId} ${msg.text}`
                      : msg.text || msg.emoteId || ""}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.emotesRow}
      >
        {QUICK_EMOTES.map((emote) => (
          <TouchableOpacity
            key={emote.id}
            activeOpacity={0.8}
            hitSlop={TOUCH_SLOP}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel={`إرسال ${emote.label}`}
            onPress={() => handleQuickEmote(emote.id)}
            style={[
              styles.emoteChip,
              {
                backgroundColor: appTheme.surfaces.pillSurface,
                borderColor: appTheme.surfaces.pillBorder,
                opacity: canSend ? 1 : 0.5,
              },
            ]}
          >
            <Text style={[styles.emoteText, { color: appTheme.colors.cream }]}>{emote.id}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.composerRow}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={handleSendText}
          placeholder="اكتب رسالة سريعة…"
          placeholderTextColor={appTheme.colors.mint}
          maxLength={ONLINE_CHAT_MAX_LENGTH}
          editable={canSend}
          returnKeyType="send"
          style={[
            styles.input,
            {
              backgroundColor: appTheme.surfaces.pillSurface,
              borderColor: appTheme.surfaces.pillBorder,
              color: appTheme.colors.cream,
            },
          ]}
        />
        <TouchableOpacity
          activeOpacity={0.84}
          disabled={!canSend || draft.trim().length === 0}
          accessibilityRole="button"
          accessibilityLabel="إرسال الرسالة"
          onPress={handleSendText}
          style={[
            styles.sendBtn,
            {
              backgroundColor: appTheme.colors.gold,
              borderColor: appTheme.colors.goldPale,
              opacity: canSend && draft.trim().length > 0 ? 1 : 0.5,
            },
          ]}
        >
          <Text style={[styles.sendBtnText, { color: appTheme.colors.night }]}>إرسال</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    direction: "ltr",
    borderRadius: 16,
    padding: 12,
    gap: 8,
  },
  headerRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 15,
    textAlign: rtlTextAlign(),
  },
  countHint: {
    fontFamily: APP_FONTS.regular,
    fontSize: 11,
  },
  messagesBox: {
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 68,
    overflow: "hidden",
  },
  emptyWrap: {
    paddingVertical: 20,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    fontFamily: APP_FONTS.regular,
    fontSize: 12,
    textAlign: "center",
  },
  messagesList: {
    padding: 8,
    gap: 6,
  },
  messageRow: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 2,
  },
  messageHeader: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
  },
  senderName: {
    fontFamily: APP_FONTS.bold,
    fontSize: 11,
    textAlign: rtlTextAlign(),
  },
  messageBody: {
    fontFamily: APP_FONTS.regular,
    fontSize: 13,
    textAlign: rtlTextAlign(),
  },
  emotesRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
    paddingVertical: 2,
  },
  emoteChip: {
    width: 36,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emoteText: {
    fontSize: 16,
  },
  composerRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
  },
  input: {
    flex: 1,
    minWidth: 0,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontFamily: APP_FONTS.regular,
    fontSize: 13,
    textAlign: rtlTextAlign(),
  },
  sendBtn: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
  },
});
