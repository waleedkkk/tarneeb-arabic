import { arabicRow } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME, WEB_SAFE_MODAL_ANIMATION } from "@/lib/tarneeb/viewport-width";
import { CameraView, type BarcodeScanningResult, useCameraPermissions } from "expo-camera";
import QRCode from "react-native-qrcode-svg";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import * as Network from "expo-network";
import { useAccountController } from "@/hooks/useAccountController";
import {
  LOCAL_ROOM_JOIN_TIMEOUT_MS,
  parseManualRoomDetails,
  resolveRoomInput,
  roomConnectionCountdownCopy,
  shouldPromptProfileSave,
} from "@/lib/tarneeb/local-room-utils";
import { useLocalRoom } from "@/lib/tarneeb/local-room-context";
import { useRtcRoom } from "@/lib/tarneeb/rtc-room-context";
import { getApiBaseUrl } from "@/constants/oauth";
import { decodeManualRtcPayload, isManualRtcPayload } from "@/lib/tarneeb/network/manual-rtc-signaling";
import { LOCAL_ROOM_PORT } from "@/lib/tarneeb/local-room-transport";
import { isShortCode, resolveShortCodeAny } from "@/lib/tarneeb/network/short-code";
import { LAN_ROOM_GATEWAY_PATH } from "@/lib/tarneeb/network/protocol-v2";
import { parseRoomDescriptor } from "@/lib/tarneeb/network/room-descriptor";
import { useWebModalEscape } from "@/hooks/useWebModalEscape";
import type { Seat } from "@/lib/tarneeb/types";

type Mode = "menu" | "create" | "host" | "join" | "scanner";
type JoinErrorAction = "retry" | "scan" | "permission" | null;

function isWssDescriptor(value: string): boolean {
  const parsed = parseRoomDescriptor(value);
  return Boolean(parsed.descriptor && new URL(parsed.descriptor.signalingUrl).pathname === LAN_ROOM_GATEWAY_PATH);
}

/** إجراء غرفة معلّق بانتظار إجابة سؤال حفظ الاسم في الحساب. */
type PendingRoomAction = { kind: "create" } | { kind: "createWss" } | { kind: "createManual" } | { kind: "join"; data: string };

export function LocalRoomSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const appTheme = useAppTheme();
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const usingRtc = !room.nativeSupported && rtc.supported && !room.secureRoom;
  const { discoverRooms, leaveRoom, stopDiscovering } = room;
  const [mode, setMode] = useState<Mode>("menu");
  const [name, setName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const wssInput = isWssDescriptor(roomCode);
  const usingJoinRtc = usingRtc && !wssInput;
  const [permission, requestPermission] = useCameraPermissions();
  const [requestingCamera, setRequestingCamera] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinErrorAction, setJoinErrorAction] = useState<JoinErrorAction>(null);
  const [joinMillisecondsRemaining, setJoinMillisecondsRemaining] = useState(LOCAL_ROOM_JOIN_TIMEOUT_MS);
  const [showJoinSuccess, setShowJoinSuccess] = useState(false);
  const previousRoomStatus = useRef(room.status);
  const joinSuccessTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // اسم الحساب المحفوظ (إن وُجد) لتعبئة حقل الاسم — وعرض سؤال الحفظ عند غيابه.
  const { snapshot: accountSnapshot, refresh: refreshAccount, saveProfile } = useAccountController();
  const profileName = accountSnapshot.profile?.name?.trim() || null;
  const userTypedNameRef = useRef(false);
  const [pendingAction, setPendingAction] = useState<PendingRoomAction | null>(null);

  useEffect(() => {
    if (!visible) return;
    const status = usingRtc ? rtc.status : room.status;
    const role = usingRtc ? rtc.role : room.role;
    if (status === "hosting" || status === "ready" || status === "playing") {
      setMode(role === "host" ? "host" : "join");
    }
  }, [room.role, room.status, rtc.role, rtc.status, usingRtc, visible]);

  useEffect(() => {
    const currentStatus = usingRtc ? rtc.status : room.status;
    const currentRole = usingRtc ? rtc.role : room.role;
    const joinedNow = visible && currentRole === (usingRtc ? "guest" : "client") && currentStatus === "ready" && previousRoomStatus.current === "joining";
    previousRoomStatus.current = currentStatus;
    if (!joinedNow) return;
    if (joinSuccessTimer.current) clearTimeout(joinSuccessTimer.current);
    setShowJoinSuccess(true);
    joinSuccessTimer.current = setTimeout(() => {
      setShowJoinSuccess(false);
      joinSuccessTimer.current = null;
    }, 1600);
  }, [room.role, room.status, rtc.role, rtc.status, usingRtc, visible]);

  useEffect(() => () => {
    if (joinSuccessTimer.current) clearTimeout(joinSuccessTimer.current);
  }, []);

  useEffect(() => {
    if (usingRtc || mode !== "join") return;
    discoverRooms();
    return () => stopDiscovering();
  }, [discoverRooms, mode, stopDiscovering, usingRtc]);

  useEffect(() => {
    if (usingRtc || room.status !== "joining") {
      setJoinMillisecondsRemaining(LOCAL_ROOM_JOIN_TIMEOUT_MS);
      return;
    }
    const deadline = Date.now() + LOCAL_ROOM_JOIN_TIMEOUT_MS;
    const update = () => setJoinMillisecondsRemaining(Math.max(0, deadline - Date.now()));
    update();
    const interval = setInterval(update, 250);
    const timeout = setTimeout(() => {
      setJoinError("انتهت مهلة الاتصال. تأكد من اتصال الأجهزة بالشبكة نفسها ومن بقاء غرفة المضيف مفتوحة، ثم حاول مجددًا.");
      setJoinErrorAction("retry");
      void leaveRoom();
    }, LOCAL_ROOM_JOIN_TIMEOUT_MS);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [leaveRoom, room.status, usingRtc]);

  const setFlowError = (message: string | null, action: JoinErrorAction = null) => {
    setJoinError(message);
    setJoinErrorAction(action);
  };

  const closeOrLeave = async () => {
    if (rtc.role !== null) await rtc.leaveRtcRoom();
    if (room.status !== "idle" || room.role !== null) await room.leaveRoom();
    setFlowError(null);
    setMode("menu");
    onClose();
  };
  useWebModalEscape(visible, () => {
    void closeOrLeave();
  });

  // تعبئة حقل الاسم من الحساب عند فتح الشاشة — مرة واحدة ما لم يكتب المستخدم.
  useEffect(() => {
    if (!visible) {
      setPendingAction(null);
      return;
    }
    userTypedNameRef.current = false;
    void refreshAccount();
  }, [refreshAccount, visible]);
  useEffect(() => {
    if (visible && !userTypedNameRef.current && profileName) setName(profileName);
  }, [profileName, visible]);

  const handleNameChange = (value: string) => {
    userTypedNameRef.current = true;
    setName(value);
  };

  const runRoomAction = async (action: PendingRoomAction) => {
    if (action.kind === "create") {
      if (usingRtc) {
        await rtc.createRtcRoom(name);
        return;
      }
      await room.createRoom(name);
      return;
    }
    if (action.kind === "createWss") {
      await room.createWssRoom(name);
      return;
    }
    if (action.kind === "createManual") {
      await rtc.createManualRoom(name);
      return;
    }
    const data = action.data;
    // مسار يدوي QR (دون خادم): العرض ينضم كضيف، والجواب يقبله مضيف يدوي فقط.
    if (isManualRtcPayload(data)) {
      let payload;
      try {
        payload = decodeManualRtcPayload(data);
      } catch (cause) {
        setFlowError(cause instanceof Error ? cause.message : "رمز يدوي غير صالح.", "retry");
        return;
      }
      if (payload.kind === "offer") {
        if (rtc.role === "host" && rtc.manualOfferPayload) {
          setFlowError("أنت المضيف — امسح جواب الضيف لا رمز عرض.", "retry");
          return;
        }
        await rtc.joinManualOffer(data, name);
        return;
      }
      await rtc.acceptManualAnswer(data);
      return;
    }
    // رمز قصير (6 أرقام): يُحل lan أولًا ثم rtc — نفس منطق الدخول في كل المسارات.
    // دون إنترنت لا معنى لنداء الدليل المركزي: تلميح يوجه لـ QR/اليدوي بدل الفشل.
    if (isShortCode(data)) {
      try {
        const networkState = await Network.getNetworkStateAsync();
        if (networkState.isInternetReachable === false) {
          setFlowError("الرمز القصير يحتاج إنترنت — دون اتصال امسح QR أو أدخل التفاصيل يدويًا.", "retry");
          return;
        }
      } catch {
        // تعذر الفحص: نتابع لمحاولة الخادم كالمعتاد
      }
      const resolved = await resolveShortCodeAny(getApiBaseUrl(), data);
      if (!resolved) {
        setFlowError("الرمز غير صحيح أو انتهت الغرفة.", "retry");
        return;
      }
      if (resolved.scope === "lan") await room.joinWssRoomDescriptor(resolved.descriptor, name);
      else await rtc.joinRtcRoomDescriptor(resolved.descriptor, name);
      return;
    }
    if (isWssDescriptor(data)) {
      await room.joinWssRoom(data, name);
      return;
    }
    if (usingJoinRtc) {
      await rtc.joinRtcRoom(data, name);
      return;
    }
    let clientIp: string | null = null;
    try {
      clientIp = await Network.getIpAddressAsync();
    } catch {
      // ignore
    }
    const result = resolveRoomInput(data, {
      discoveredRooms: room.discoveredRooms,
      clientIp,
    });
    if (!result.details) {
      setFlowError(result.message, "retry");
      return;
    }
    await room.joinRoom(result.details, name);
  };

  /**
   * بوابة الإنشاء/الانضمام: إن كتب المستخدم اسمًا ولا يوجد اسم في الحساب،
   * يُعلَّق الإجراء ويُعرَض سؤال الحفظ بدل تنفيذه فورًا.
   */
  const requestRoomAction = (action: PendingRoomAction) => {
    if (pendingAction) return;
    setFlowError(null);
    if (shouldPromptProfileSave(profileName, name)) setPendingAction(action);
    else void runRoomAction(action);
  };

  const resolvePendingAction = async (save: boolean) => {
    const action = pendingAction;
    setPendingAction(null);
    if (!action) return;
    if (save) {
      const typed = name.trim();
      if (typed) {
        await saveProfile({
          name: typed,
          avatarKey: accountSnapshot.profile?.avatarKey ?? "male",
          avatarUri: accountSnapshot.profile?.avatarUri,
        });
      }
    }
    void runRoomAction(action);
  };

  const create = () => requestRoomAction({ kind: "create" });
  const createManual = () => requestRoomAction({ kind: "createManual" });

  const createWss = () => requestRoomAction({ kind: "createWss" });

  const join = (data = roomCode) => requestRoomAction({ kind: "join", data });
  // الإدخال اليدوي: تحقق محلي خالص ثم انضمام TCP مباشر — يعمل دون إنترنت تمامًا.
  const onJoinManual = (fields: { host: string; port: string; roomId: string; key: string }) => {
    if (!name.trim()) {
      setFlowError("اكتب اسمك أولًا.", "retry");
      return;
    }
    const parsed = parseManualRoomDetails(fields);
    if (!parsed.details) {
      setFlowError(parsed.message, "retry");
      return;
    }
    setFlowError(null);
    void room.joinRoom(parsed.details, name.trim());
  };

  const scan = async () => {
    setFlowError(null);
    if (permission?.granted) {
      setMode("scanner");
      return;
    }
    setRequestingCamera(true);
    try {
      const result = await requestPermission();
      if (result.granted) {
        setMode("scanner");
      } else {
        setFlowError(
          result.canAskAgain ? "نحتاج إذن الكاميرا لمسح رمز الغرفة. اضغط المحاولة واسمح بالوصول." : "تم إيقاف إذن الكاميرا. فعّله من إعدادات الهاتف أو استخدم إدخال رمز الغرفة يدويًا.",
          result.canAskAgain ? "permission" : null,
        );
      }
    } catch {
      setFlowError("تعذر فتح الكاميرا الآن. حاول مرة أخرى أو استخدم إدخال رمز الغرفة يدويًا.", "permission");
    } finally {
      setRequestingCamera(false);
    }
  };

  const onBarcodeScanned = (result: BarcodeScanningResult) => {
    setMode("join");
    setRoomCode(result.data);
    if (usingRtc || isWssDescriptor(result.data)) {
      setFlowError(null);
      if (name.trim()) void join(result.data);
      return;
    }
    const parsed = resolveRoomInput(result.data, { discoveredRooms: room.discoveredRooms });
    if (!parsed.details) {
      setFlowError(parsed.message, "scan");
      return;
    }
    setFlowError(null);
  };

  const visibleJoinError = joinError ?? (mode === "join" ? (usingRtc ? rtc.error : room.error) : null);
  const retryErrorAction = joinErrorAction === "scan" ? () => void scan() : joinErrorAction === "permission" ? () => void scan() : joinErrorAction === "retry" || roomCode.trim() ? () => void join() : undefined;
  const retryErrorLabel = joinErrorAction === "scan" ? "إعادة المسح" : joinErrorAction === "permission" ? "طلب الإذن مجددًا" : "إعادة المحاولة";

  const isTactile = appTheme.style.styleFamily === "tactile";
  return (
    <Modal transparent visible={visible} animationType={WEB_SAFE_MODAL_ANIMATION} presentationStyle="overFullScreen" onRequestClose={() => void closeOrLeave()}>
      <View style={[styles.modalBackdrop, { backgroundColor: appTheme.chrome.desktopBackdrop }]}>
      <SafeAreaView style={[styles.page, { backgroundColor: appTheme.colors.ink }, WEB_MODAL_SHEET_FRAME]} edges={["top", "left", "right", "bottom"]}>
        <View style={[styles.header, { borderColor: appTheme.surfaces.divider }]}>
          <View>
            <Text style={[styles.title, { color: appTheme.colors.cream }]}>العب مع أصدقائك</Text>
            <Text style={[styles.subtitle, { color: appTheme.colors.mint }]}>غرفة خاصة أونلاين برمز قصير أو على شبكة Wi‑Fi</Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="إغلاق الغرفة المحلية"
            style={[
              styles.close,
              {
                backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,255,255,0.12)",
                borderWidth: isTactile ? 1 : 0,
                borderColor: appTheme.surfaces.divider,
              },
            ]}
            onPress={() => void closeOrLeave()}
          >
            <Text style={[styles.closeText, { color: appTheme.colors.cream }]}>×</Text>
          </TouchableOpacity>
        </View>

        {!room.nativeSupported && !rtc.supported ? <NativeBuildNotice /> : null}
        {!room.nativeSupported && rtc.supported ? <RtcBuildNotice message={rtc.statusMessage} /> : null}
        {mode !== "join" && (usingRtc ? rtc.error : room.error) ? <ErrorCard message={usingRtc ? rtc.error ?? "" : room.error ?? ""} /> : null}
        {mode === "menu" && <Menu onCreate={() => setMode("create")} onJoin={() => setMode("join")} disabled={!room.nativeSupported && !rtc.supported} />}
        {pendingAction ? <SaveNamePrompt name={name.trim()} onSave={() => void resolvePendingAction(true)} onSkip={() => void resolvePendingAction(false)} /> : null}
        {mode === "create" && <CreateForm name={name} onNameChange={handleNameChange} onBack={() => setMode("menu")} onCreate={() => void create()} onCreateManual={usingRtc ? () => void createManual() : undefined} onCreateWss={!usingRtc && room.nativeSupported ? () => void createWss() : undefined} busy={usingRtc ? rtc.status === "hosting" || rtc.status === "joining" : room.status === "hosting"} />}
        {mode === "host" && (usingRtc ? (rtc.manualOfferPayload ? <ManualHostLobby onStart={rtc.startRtcMatch} onLeave={() => void closeOrLeave()} onScanAnswer={() => void scan()} onRefreshOffer={() => void rtc.refreshManualOffer()} /> : <RtcHostLobby onStart={rtc.startRtcMatch} onLeave={() => void closeOrLeave()} />) : <HostLobby onStart={room.startRoomMatch} onLeave={() => void closeOrLeave()} />)}
        {mode === "join" && <JoinForm name={name} roomCode={roomCode} onNameChange={handleNameChange} onRoomCodeChange={(value) => { setRoomCode(value); setFlowError(null); }} onBack={() => { setFlowError(null); setMode("menu"); }} onScan={() => void scan()} onJoin={() => void join()} onCancel={() => void (usingJoinRtc ? rtc.leaveRtcRoom() : room.leaveRoom())} onJoinManual={onJoinManual} busy={usingJoinRtc ? rtc.status === "joining" : room.status === "joining"} millisecondsRemaining={joinMillisecondsRemaining} requestingCamera={requestingCamera} permissionGranted={Boolean(permission?.granted)} error={visibleJoinError} errorActionLabel={retryErrorLabel} onErrorAction={retryErrorAction} usingRtc={usingJoinRtc} wssDescriptor={wssInput} />}
        {mode === "scanner" && <Scanner onBack={() => setMode("join")} onScanned={onBarcodeScanned} />}
        <JoinSuccessToast visible={showJoinSuccess} />
      </SafeAreaView>
      </View>
    </Modal>
  );
}

function Menu({ onCreate, onJoin, disabled }: { onCreate: () => void; onJoin: () => void; disabled: boolean }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  return (
    <View style={styles.content}>
      <View
        style={[
          styles.hero,
          {
            backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.pine,
            borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
            borderWidth: isTactile ? 1.5 : 1,
            borderBottomWidth: isTactile ? 4 : 1,
          },
        ]}
      >
        <Text style={[styles.heroIcon, { color: appTheme.colors.gold }]}>⌁</Text>
        <Text style={[styles.heroTitle, { color: appTheme.colors.cream }]}>لعب مع أصدقائك قريبًا</Text>
        <Text style={[styles.heroText, { color: appTheme.colors.mintPale }]}>أنشئ الغرفة من جهاز واحد، ثم يقرأ اللاعبون رمز الدعوة من هواتفهم.</Text>
      </View>
      <View
        style={[
          styles.networkReady,
          {
            backgroundColor: isTactile ? appTheme.chrome.homeCardSolvedBg : "rgba(88,214,141,0.14)",
            borderColor: isTactile ? appTheme.chrome.memberActiveBorder : "rgba(88,214,141,0.24)",
          },
        ]}
      >
        <View style={[styles.networkDot, { backgroundColor: isTactile ? appTheme.colors.slate : "#58D68D" }]} />
        <Text style={[styles.networkReadyText, { color: appTheme.colors.mintPale }]}>الخطوة الأولى: اتصلوا بالشبكة المحلية نفسها</Text>
      </View>
      <Action label="إنشاء غرفة" hint="للمضيف: اعرض رمز الدعوة للاعبين" onPress={onCreate} disabled={disabled} primary />
      <Action label="انضمام إلى غرفة" hint="للاعب: امسح رمز QR من جهاز المضيف" onPress={onJoin} disabled={disabled} />
      <View
        style={[
          styles.note,
          {
            backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,255,255,0.07)",
            borderWidth: isTactile ? 1 : 0,
            borderColor: appTheme.surfaces.divider,
          },
        ]}
      >
        <Text style={[styles.noteTitle, { color: accentText }]}>كيف تعمل الغرفة؟</Text>
        <Text style={[styles.noteText, { color: appTheme.colors.mintPale }]}>١. ينشئ لاعب غرفة. ٢. ينضم لاعب واحد على الأقل. ٣. يبدأ المضيف المباراة فتُوزَّع البوتات عشوائيًا، ولكل لاعب خيار إشراك شريكه المخصص.</Text>
      </View>
    </View>
  );
}

function CreateForm({ name, onNameChange, onBack, onCreate, onCreateManual, onCreateWss, busy }: { name: string; onNameChange: (value: string) => void; onBack: () => void; onCreate: () => void; onCreateManual?: () => void; onCreateWss?: () => void; busy: boolean }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const inputThemeStyle = {
    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.07)",
    color: appTheme.colors.cream,
    borderWidth: isTactile ? 1.5 : 1,
    borderColor: isTactile ? appTheme.style.cardBorderColor : "rgba(255,248,231,0.22)",
  };
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <FlowProgress current={1} />
      <StepTitle title="أنشئ غرفتك" text="اكتب الاسم الذي سيظهر لزملائك، ثم سننشئ رمز دعوة فريدًا." />
      <Label text="اسمك على الطاولة" />
      <TextInput value={name} onChangeText={onNameChange} placeholder="مثال: أحمد" placeholderTextColor={appTheme.colors.mint} style={[styles.input, inputThemeStyle]} maxLength={20} textAlign="right" />
      <Text style={[styles.fieldHint, { color: appTheme.colors.mint }]}>هذا الاسم يظهر في قائمة اللاعبين فقط.</Text>
      <Action label={busy ? "يُنشئ الغرفة…" : "إنشاء الغرفة"} hint={busy ? "نحضّر رمز الدعوة" : name.trim() ? "بعدها شارك رمز QR مع أصدقائك" : "اكتب اسمك للمتابعة"} onPress={onCreate} disabled={busy || !name.trim()} loading={busy} primary />
      {onCreateWss ? <Action label="إنشاء غرفة WSS للمشاركة مع PWA" hint="يتطلب تسجيل دخول واتصالًا آمنًا" onPress={onCreateWss} disabled={busy || !name.trim()} /> : null}
      {onCreateManual ? <Action label="غرفة دون إنترنت" hint="تبادل رمزي QR بين المتصفحات مباشرة" onPress={onCreateManual} disabled={busy || !name.trim()} /> : null}
      <Back onPress={onBack} />
    </ScrollView>
  );
}

function HostLobby({ onStart, onLeave }: { onStart: () => void; onLeave: () => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const room = useLocalRoom();
  const humans = room.members.filter((member) => member.connected && !member.isVirtual).length;
  const canStart = humans >= 2;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <FlowProgress current={2} />
      <StepTitle title="غرفتك جاهزة للمشاركة" text="يمكنك البدء بلاعبين أو ثلاثة؛ المقاعد الناقصة تُملأ ببوتات عشوائية عند البدء، ولكل لاعب خيار إشراك شريكه المخصص من صفّه." />
      <View
        style={[
          styles.hostStatus,
          {
            backgroundColor: isTactile ? appTheme.chrome.homeCardSolvedBg : "rgba(88,214,141,0.14)",
            borderColor: isTactile ? appTheme.chrome.memberActiveBorder : "rgba(88,214,141,0.26)",
          },
        ]}
      >
        <View style={[styles.hostStatusDot, { backgroundColor: isTactile ? appTheme.colors.slate : "#58D68D" }]} />
        <Text style={[styles.hostStatusText, { color: appTheme.colors.mintPale }]}>{canStart ? "التشكيل جاهز لموافقتك" : "بانتظار انضمام لاعب بشري واحد على الأقل"}</Text>
      </View>
      {room.roomQrData ? (
        <View style={[styles.qrCard, { backgroundColor: "#FFFCF5" }, isTactile && { borderWidth: 1, borderBottomWidth: 2.5, borderColor: appTheme.style.cardBorderColor }]}>
          <QRCode value={room.roomQrData} size={190} color="#3B3028" backgroundColor="#FFFCF5" />
          <Text style={[styles.roomCodeLabel, { color: "#6B5E52" }]}>{room.roomJoinCode ? "رمز الغرفة (أرقام فقط)" : room.secureRoom ? "رمز دعوة WSS" : "رمز الغرفة (أرقام فقط)"}</Text>
          <Text style={[styles.roomCode, { color: "#3B3028" }]}>{room.roomJoinCode ?? room.roomDetails?.roomId ?? "—"}</Text>
          {room.roomJoinCode ? <Text style={[styles.qrHint, { color: "#6B5E52" }]}>شاركه فقط مع لاعبيك</Text> : null}
          <Text style={[styles.qrHint, { color: "#6B5E52" }]}>{room.secureRoom ? "يمسح كل لاعب وصف الدعوة كاملًا أو يصقه يدويًا" : "يمسح كل لاعب الرمز من شاشة الانضمام أو يكتب الأرقام"}</Text>
          {!room.secureRoom && room.roomDetails ? (
            <View style={styles.manualDetails}>
              <Text style={[styles.manualDetailsTitle, { color: "#3B3028" }]}>تفاصيل يدوية (لمن تعذر عليه المسح)</Text>
              <Text style={[styles.manualDetailsText, { color: "#3B3028" }]}>المضيف: {room.roomDetails.host}:{room.roomDetails.port}</Text>
              <Text style={[styles.manualDetailsText, { color: "#3B3028" }]}>الرمز: {room.roomDetails.roomId}</Text>
              <Text style={[styles.manualDetailsText, { color: "#3B3028" }]}>المفتاح: {room.roomDetails.key}</Text>
            </View>
          ) : null}
        </View>
      ) : <LoadingCard title="يُحضّر رمز الدعوة" text="لحظة من فضلك…" />}
      <SeatPlan members={room.members} localSeat={room.localSeat} customPartnerName={room.customPartnerName} partnerChoice={room.partnerChoice} onPartnerChoice={room.setPartnerChoice} canKick={room.role === "host"} onKickPlayer={room.kickPlayer} />
      <Action label={canStart ? "وافق وابدأ المباراة" : "بانتظار لاعب بشري"} hint={canStart ? `سيبدأ اللعب بـ ${humans} لاعبين بشريين مع بوتات عشوائية` : "يتطلب البدء لاعبين بشريين على الأقل"} onPress={onStart} disabled={!canStart} primary />
      <Back label="إلغاء الغرفة" onPress={onLeave} />
    </ScrollView>
  );
}

/**
 * تشكيل المقاعد: البوتات تُوزَّع عشوائيًا لحظة البدء — لا اختيار يدوي.
 * كل لاعب بشري يرى في صفّه مفتاحًا (إن كان لديه شريك مخصص): اللعب مع
 * شريكه المخصص أو مع بوت عشوائي.
 */
function SeatPlan({ members, localSeat, customPartnerName, partnerChoice, onPartnerChoice, canKick, onKickPlayer }: {
  members: ReturnType<typeof useLocalRoom>["members"];
  localSeat: Seat;
  customPartnerName: string | null;
  partnerChoice: "custom" | "random";
  onPartnerChoice: (useCustom: boolean) => void;
  /** المضيف فقط: يظهر زر «طرد» بجانب كل لاعب بشري متصل غير المضيف نفسه. */
  canKick?: boolean;
  onKickPlayer?: (seat: Seat) => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  return (
    <View
      style={[
        styles.membersCard,
        {
          backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,255,255,0.08)",
          borderColor: isTactile ? appTheme.style.cardBorderColor : "transparent",
          borderWidth: isTactile ? 1.5 : 0,
          borderBottomWidth: isTactile ? 3 : 0,
        },
      ]}
    >
      <View style={styles.memberHeader}>
        <Text style={[styles.membersTitle, { color: appTheme.colors.cream }]}>تشكيل المقاعد</Text>
        <Text style={[styles.memberCount, { color: appTheme.colors.gold }]}>{members.filter((member) => member.connected && !member.isVirtual).length}/4 بشر</Text>
      </View>
      {([0, 1, 2, 3] as Seat[]).map((seat) => {
        const member = members.find((item) => item.seat === seat);
        const virtual = member?.isVirtual ?? false;
        const isMine = seat === localSeat && !member?.isVirtual;
        const displayName = virtual ? "بوت عشوائي" : (member?.name ?? "يُحضّر المقعد");
        return (
          <View key={seat} style={styles.seatBlock}>
            <View style={styles.memberRow}>
              <View style={[styles.memberDot, member?.connected && [styles.memberDotOnline, { backgroundColor: isTactile ? appTheme.colors.slate : "#58D68D" }], virtual && [styles.memberDotVirtual, { backgroundColor: appTheme.colors.gold }]]} />
              <Text style={[styles.memberName, { color: appTheme.colors.cream }]}>{displayName}</Text>
              <Text style={[styles.memberSeat, { color: appTheme.colors.mint }]}>{seat === 0 ? "المضيف" : `المقعد ${seat + 1}`}</Text>
              {canKick && member && !virtual && member.connected && seat !== localSeat ? (
                <TouchableOpacity
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel={`طرد ${displayName} من الغرفة`}
                  onPress={() => onKickPlayer?.(seat)}
                  style={[
                    styles.kickBtn,
                    {
                      borderColor: appTheme.colors.danger,
                      backgroundColor: isTactile ? "rgba(185,28,28,0.12)" : APP_COLORS.dangerSoft,
                    },
                  ]}
                >
                  <Text style={[styles.kickBtnText, { color: isTactile ? appTheme.colors.dangerSoft : appTheme.colors.danger }]}>طرد</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {virtual ? (
              <View style={styles.virtualCopy}>
                <Text style={[styles.virtualHint, { color: accentText }]}>الشخصية تُحدَّد عشوائيًا عند بدء المباراة</Text>
              </View>
            ) : null}
            {isMine && customPartnerName ? (
              <View style={styles.virtualCopy}>
                <Text style={[styles.virtualHint, { color: accentText }]}>زميلك عند البدء:</Text>
                <View style={styles.personaPicker}>
                  <TouchableOpacity
                    activeOpacity={0.82}
                    accessibilityRole="button"
                    accessibilityState={{ selected: partnerChoice === "custom" }}
                    accessibilityLabel={`اللعب مع شريكك المخصص ${customPartnerName}`}
                    onPress={() => onPartnerChoice(true)}
                    style={[
                      styles.personaChip,
                      {
                        backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.12)",
                        borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.2)",
                      },
                      partnerChoice === "custom" && [
                        styles.personaChipSelected,
                        { backgroundColor: appTheme.colors.gold, borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.goldPale },
                      ],
                    ]}
                  >
                    <Text style={[styles.personaChipText, { color: appTheme.colors.mintPale }, partnerChoice === "custom" && [styles.personaChipTextSelected, { color: appTheme.colors.night }]]}>شريكي: {customPartnerName}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    activeOpacity={0.82}
                    accessibilityRole="button"
                    accessibilityState={{ selected: partnerChoice === "random" }}
                    accessibilityLabel="اللعب مع بوت عشوائي"
                    onPress={() => onPartnerChoice(false)}
                    style={[
                      styles.personaChip,
                      {
                        backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.12)",
                        borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.2)",
                      },
                      partnerChoice === "random" && [
                        styles.personaChipSelected,
                        { backgroundColor: appTheme.colors.gold, borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.goldPale },
                      ],
                    ]}
                  >
                    <Text style={[styles.personaChipText, { color: appTheme.colors.mintPale }, partnerChoice === "random" && [styles.personaChipTextSelected, { color: appTheme.colors.night }]]}>عشوائي</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function ClientLobby({ onLeave }: { onLeave: () => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const room = useLocalRoom();
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <FlowProgress current={2} />
      <StepTitle title="تم الانضمام إلى الغرفة" text="البوتات تُوزَّع عشوائيًا عند البدء. إن كان لديك شريك مخصص، اختره من صفّك أو اترك العشوائي." />
      <SeatPlan members={room.members} localSeat={room.localSeat} customPartnerName={room.customPartnerName} partnerChoice={room.partnerChoice} onPartnerChoice={room.setPartnerChoice} />
      <View style={[styles.waitingCard, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
        <ActivityIndicator color={appTheme.colors.gold} />
        <Text style={[styles.waitingText, { color: accentText }]}>بانتظار موافقة المضيف وبدء المباراة</Text>
      </View>
      <Back label="مغادرة الغرفة" onPress={onLeave} />
    </ScrollView>
  );
}

function JoinForm({ name, roomCode, onNameChange, onRoomCodeChange, onBack, onScan, onJoin, onJoinManual, onCancel, busy, millisecondsRemaining, requestingCamera, permissionGranted, error, errorActionLabel, onErrorAction, usingRtc, wssDescriptor }: { name: string; roomCode: string; onNameChange: (value: string) => void; onRoomCodeChange: (value: string) => void; onBack: () => void; onScan: () => void; onJoin: () => void; onCancel: () => void; busy: boolean; millisecondsRemaining: number; requestingCamera: boolean; permissionGranted: boolean; error: string | null; errorActionLabel: string; onErrorAction?: () => void; usingRtc: boolean; wssDescriptor: boolean; onJoinManual: (fields: { host: string; port: string; roomId: string; key: string }) => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const inputThemeStyle = {
    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.07)",
    color: appTheme.colors.cream,
    borderWidth: isTactile ? 1.5 : 1,
    borderColor: isTactile ? appTheme.style.cardBorderColor : "rgba(255,248,231,0.22)",
  };
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const [manualHost, setManualHost] = useState("");
  const [manualPort, setManualPort] = useState(String(LOCAL_ROOM_PORT));
  const [manualRoomId, setManualRoomId] = useState("");
  const [manualKey, setManualKey] = useState("");
  if (usingRtc && rtc.role === "guest" && rtc.status === "ready") return <RtcClientLobby onLeave={onCancel} />;
  if (!usingRtc && room.role === "client" && room.status === "ready") return <ClientLobby onLeave={onCancel} />;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <FlowProgress current={2} />
      <StepTitle title="انضم إلى الغرفة" text={usingRtc ? "اكتب اسمك، ثم امسح رمز دعوة WebRTC كاملًا أو الصقه يدويًا." : wssDescriptor ? "اكتب اسمك، ثم الصق وصف دعوة WSS الذي يعرضه المضيف الأصلي." : "اكتب اسمك أولًا، ثم امسح رمز المضيف أو أدخل الرمز الرقمي يدويًا."} />
      {error ? <ErrorCard message={error} actionLabel={onErrorAction ? errorActionLabel : undefined} onAction={onErrorAction} /> : null}
      <Label text="اسمك على الطاولة" />
      <TextInput value={name} onChangeText={onNameChange} placeholder="مثال: سارة" placeholderTextColor={appTheme.colors.mint} style={[styles.input, inputThemeStyle]} maxLength={20} textAlign="right" />
      <Text style={[styles.fieldHint, { color: appTheme.colors.mint }]}>سيظهر الاسم للمضيف وبقية اللاعبين.</Text>
      <Action label={requestingCamera ? "يفتح الكاميرا…" : "مسح رمز QR"} hint={requestingCamera ? "يُطلب إذن الكاميرا" : permissionGranted ? "افتح الكاميرا واقرأ الرمز" : "سيُطلب إذن الكاميرا عند المتابعة"} onPress={onScan} disabled={requestingCamera || busy || !name.trim()} loading={requestingCamera} primary />
      <View style={styles.choiceDivider}>
        <View style={[styles.choiceLine, { backgroundColor: appTheme.surfaces.divider }]} />
        <Text style={[styles.choiceText, { color: appTheme.colors.mint }]}>{usingRtc || wssDescriptor ? "أو الصق وصف رمز الدعوة كاملًا" : "أو أدخل رمز الغرفة (أرقام فقط)"}</Text>
        <View style={[styles.choiceLine, { backgroundColor: appTheme.surfaces.divider }]} />
      </View>
      <TextInput value={roomCode} onChangeText={onRoomCodeChange} placeholder={usingRtc || wssDescriptor ? "tarneeb://room/v2?…" : "مثال: 045821"} placeholderTextColor={appTheme.colors.mint} style={[styles.input, usingRtc || wssDescriptor ? styles.descriptorInput : styles.codeInput, inputThemeStyle]} keyboardType={usingRtc || wssDescriptor ? "default" : "number-pad"} autoCapitalize="none" autoCorrect={false} maxLength={usingRtc || wssDescriptor ? 1_000 : 30} editable={!busy} textAlign={usingRtc || wssDescriptor ? "left" : "center"} />
      <Action label={busy ? "يتصل بالمضيف…" : "انضمام إلى الغرفة"} hint={busy ? "تأكد من بقاء جهاز المضيف مفتوحًا" : roomCode.trim() ? (usingRtc ? "سنفتح قناة بيانات WebRTC قبل دخول الغرفة" : wssDescriptor ? "سنؤكد اتصال WSS قبل دخول الغرفة" : "سنؤكد الاتصال قبل دخول الغرفة") : usingRtc || wssDescriptor ? "الصق وصف رمز الدعوة كاملًا" : "اكتب رمز الغرفة المكون من ٦ أرقام"} onPress={onJoin} disabled={busy || !name.trim() || !roomCode.trim()} loading={busy} />
      {busy && !usingRtc && !wssDescriptor ? <ConnectionCountdown millisecondsRemaining={millisecondsRemaining} onCancel={onCancel} /> : null}
      {busy && (usingRtc || wssDescriptor) ? <LoadingCard title={usingRtc ? "جارٍ فتح قناة WebRTC" : "جارٍ فتح اتصال WSS"} text={usingRtc ? rtc.statusMessage : "جارٍ مصادقة الغرفة وتأكيد اتصال الوكيل."} /> : null}
      {!usingRtc && !wssDescriptor && room.discoveredRooms.length > 0 ? (
        <View style={[styles.discovery, isTactile && { backgroundColor: "rgba(29,91,155,0.10)" }]}>
          <Text style={[styles.discoveryTitle, isTactile && { color: appTheme.colors.info }]}>تم العثور على غرف قريبة على الشبكة</Text>
          {room.discoveredRooms.map((discovered) => (
            <TouchableOpacity
              key={`${discovered.host}:${discovered.port}:${discovered.roomId}`}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel={`انضمام سريع إلى غرفة ${discovered.name} رمز ${discovered.roomId}`}
              style={[
                styles.discoveredItem,
                isTactile && { backgroundColor: appTheme.surfaces.cardSurface, borderColor: appTheme.tokens.accentBorder },
              ]}
              onPress={() => { onRoomCodeChange(discovered.roomId); void onJoin(); }}
            >
              <View style={styles.discoveredItemInfo}>
                <Text style={[styles.discoveredItemName, isTactile && { color: appTheme.colors.info }]}>{discovered.name}</Text>
                <Text style={[styles.discoveredItemCode, { color: accentText }]}>رمز: {discovered.roomId}</Text>
              </View>
              <Text style={[styles.discoveredItemBtn, { backgroundColor: isTactile ? appTheme.colors.info : appTheme.colors.ink, color: isTactile ? appTheme.tokens.primaryText : "#FFFCF5" }]}>انضمام سريع ‹</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      {!usingRtc && !wssDescriptor ? (
        <View>
          <View style={styles.choiceDivider}>
            <View style={[styles.choiceLine, { backgroundColor: appTheme.surfaces.divider }]} />
            <Text style={[styles.choiceText, { color: appTheme.colors.mint }]}>أو أدخل التفاصيل يدويًا (بلا إنترنت)</Text>
            <View style={[styles.choiceLine, { backgroundColor: appTheme.surfaces.divider }]} />
          </View>
          <Label text="عنوان IP للمضيف" />
          <TextInput value={manualHost} onChangeText={setManualHost} placeholder="مثال: 192.168.1.21" placeholderTextColor={appTheme.colors.mint} style={[styles.input, inputThemeStyle]} autoCapitalize="none" autoCorrect={false} editable={!busy} textAlign="left" />
          <Label text="المنفذ" />
          <TextInput value={manualPort} onChangeText={setManualPort} placeholder="42872" placeholderTextColor={appTheme.colors.mint} style={[styles.input, inputThemeStyle]} keyboardType="number-pad" editable={!busy} textAlign="left" />
          <Label text="رمز الغرفة" />
          <TextInput value={manualRoomId} onChangeText={setManualRoomId} placeholder="6 أرقام" placeholderTextColor={appTheme.colors.mint} style={[styles.input, inputThemeStyle]} keyboardType="number-pad" maxLength={6} editable={!busy} textAlign="center" />
          <Label text="مفتاح الغرفة" />
          <TextInput value={manualKey} onChangeText={setManualKey} placeholder="كما يظهر على شاشة المضيف" placeholderTextColor={appTheme.colors.mint} style={[styles.input, inputThemeStyle]} autoCapitalize="none" autoCorrect={false} editable={!busy} textAlign="left" />
          <Text style={[styles.fieldHint, { color: appTheme.colors.mint }]}>يعمل بلا إنترنت على نفس WiFi أو نقطة اتصال المضيف — التفاصيل معروضة على شاشته.</Text>
          <Action label="انضمام يدوي" hint="اتصال TCP مباشر لا يمر بأي خادم" onPress={() => onJoinManual({ host: manualHost, port: manualPort, roomId: manualRoomId, key: manualKey })} disabled={busy || !name.trim() || !manualHost.trim() || !manualPort.trim() || !manualRoomId.trim() || !manualKey.trim()} loading={busy} />
        </View>
      ) : null}
      {usingRtc && rtc.manualAnswerPayload ? (
        <View style={[styles.qrCard, { backgroundColor: "#FFFCF5" }, isTactile && { borderWidth: 1, borderBottomWidth: 2.5, borderColor: appTheme.style.cardBorderColor }]}>
          <QRCode value={rtc.manualAnswerPayload} size={190} color="#3B3028" backgroundColor="#FFFCF5" />
          <Text style={[styles.roomCodeLabel, { color: "#6B5E52" }]}>رمز الجواب</Text>
          <Text style={[styles.qrHint, { color: "#6B5E52" }]}>اعرضه على المضيف ليمسحه — القناة تفتح تلقائيًا</Text>
        </View>
      ) : null}
      <Back onPress={onBack} />
    </ScrollView>
  );
}

function Scanner({ onBack, onScanned }: { onBack: () => void; onScanned: (result: BarcodeScanningResult) => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const [ready, setReady] = useState(false);
  const [reading, setReading] = useState(false);
  const handleScanned = (result: BarcodeScanningResult) => {
    if (reading) return;
    setReading(true);
    onScanned(result);
  };
  const statusLabel = reading ? "نتحقق من رمز الدعوة…" : ready ? "الكاميرا جاهزة للمسح" : "نجهز الكاميرا…";
  return (
    <View style={styles.scannerPage}>
      <CameraView style={styles.camera} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onCameraReady={() => setReady(true)} onBarcodeScanned={ready && !reading ? handleScanned : undefined} />
      <View style={styles.scannerShade}>
        <View style={styles.scannerHeaderCopy}>
          <Text style={styles.scannerEyebrow}>انضمام إلى الغرفة</Text>
          <Text style={styles.scannerTitle}>{reading ? "جارٍ قراءة الرمز…" : "وجّه الكاميرا إلى رمز المضيف"}</Text>
          <Text style={styles.scannerHint}>ضع رمز QR كاملًا داخل الإطار. لا تحتاج إلى الضغط على أي زر للمسح.</Text>
        </View>
        <View style={styles.scanBox} accessibilityLabel="إطار مسح رمز QR">
          <View style={[styles.scanCorner, styles.scanCornerTopRight]} />
          <View style={[styles.scanCorner, styles.scanCornerTopLeft]} />
          <View style={[styles.scanCorner, styles.scanCornerBottomRight]} />
          <View style={[styles.scanCorner, styles.scanCornerBottomLeft]} />
          {!ready || reading ? (
            <View style={[styles.scannerLoading, { backgroundColor: appTheme.chrome.hudPillBg }]}>
              <ActivityIndicator color={appTheme.colors.gold} />
              <Text style={[styles.scannerLoadingText, { color: appTheme.colors.cream }]}>{reading ? "نتحقق من الرمز" : "نجهز الكاميرا"}</Text>
            </View>
          ) : null}
        </View>
        <View
          style={[
            styles.scannerStatus,
            ready && !reading && styles.scannerStatusReady,
            {
              backgroundColor: ready && !reading ? appTheme.chrome.hudStrongBg : appTheme.chrome.hudPillBg,
              borderColor: isTactile ? appTheme.style.cardBorderColor : "rgba(255,248,231,0.24)",
            },
          ]}
        >
          <View style={[styles.scannerStatusDot, ready && !reading && [styles.scannerStatusDotReady, { backgroundColor: isTactile ? appTheme.colors.slate : "#58D68D" }]]} />
          {!ready || reading ? <ActivityIndicator size="small" color={accentText} /> : null}
          <Text style={[styles.scannerStatusText, { color: appTheme.colors.cream }]}>{statusLabel}</Text>
        </View>
        <Text style={styles.scannerHelp}>إن تعذر المسح، ارجع وأدخل رمز الدعوة يدويًا.</Text>
        <TouchableOpacity
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="العودة لإدخال رمز الغرفة يدويًا"
          onPress={onBack}
          style={[
            styles.scannerBack,
            {
              backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceElevated : APP_COLORS.cream,
              borderColor: isTactile ? appTheme.style.cardBorderColor : "transparent",
              borderWidth: isTactile ? 1.5 : 0,
              borderBottomWidth: isTactile ? 3 : 0,
            },
          ]}
        >
          <Text style={[styles.scannerBackText, { color: isTactile ? appTheme.colors.cream : APP_COLORS.ink }]}>إدخال الرمز يدويًا</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function ErrorCard({ message, actionLabel, onAction }: { message: string; actionLabel?: string; onAction?: () => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.error,
        isTactile && { backgroundColor: "rgba(185,28,28,0.10)", borderColor: appTheme.colors.danger },
      ]}
    >
      <Text style={[styles.errorTitle, isTactile && { color: appTheme.colors.dangerSoft }]}>تعذر المتابعة</Text>
      <Text style={[styles.errorText, isTactile && { color: appTheme.colors.dangerSoft }]}>{message}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          style={[styles.errorAction, isTactile && { backgroundColor: appTheme.tokens.danger }]}
        >
          <Text style={[styles.errorActionText, isTactile && { color: appTheme.tokens.primaryText }]}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
function SaveNamePrompt({ name, onSave, onSkip }: { name: string; onSave: () => void; onSkip: () => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  return (
    <View
      style={[
        styles.saveNameCard,
        {
          backgroundColor: appTheme.surfaces.accentSoft,
          borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
          borderWidth: isTactile ? 1.5 : 1,
          borderBottomWidth: isTactile ? 3 : 1,
        },
      ]}
    >
      <Text style={[styles.saveNameTitle, { color: accentText }]}>حفظ الاسم في حسابك؟</Text>
      <Text style={[styles.saveNameText, { color: appTheme.colors.cream }]}>لا يوجد اسم محفوظ في حسابي. هل تريد حفظ «{name}» كاسم حسابك؟</Text>
      <View style={styles.saveNameRow}>
        <TouchableOpacity
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="حفظ الاسم في الحساب والمتابعة"
          onPress={onSave}
          style={[
            styles.saveNamePrimary,
            { backgroundColor: appTheme.colors.gold },
            isTactile && { borderWidth: 1.5, borderBottomWidth: 3, borderColor: appTheme.style.cardBorderColor },
          ]}
        >
          <Text style={[styles.saveNamePrimaryText, { color: appTheme.colors.night }]}>حفظ</Text>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="المتابعة بدون حفظ الاسم"
          onPress={onSkip}
          style={[
            styles.saveNameGhost,
            {
              backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.13)",
              borderWidth: isTactile ? 1 : 0,
              borderColor: appTheme.surfaces.divider,
            },
          ]}
        >
          <Text style={[styles.saveNameGhostText, { color: appTheme.colors.cream }]}>ليس الآن</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
function LoadingCard({ title, text }: { title: string; text: string }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  return (
    <View style={[styles.loadingCard, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
      <ActivityIndicator color={appTheme.colors.gold} />
      <View style={styles.loadingCopy}>
        <Text style={[styles.loadingTitle, { color: accentText }]}>{title}</Text>
        <Text style={[styles.loadingText, { color: appTheme.colors.mintPale }]}>{text}</Text>
      </View>
    </View>
  );
}
function ConnectionCountdown({ millisecondsRemaining, onCancel }: { millisecondsRemaining: number; onCancel: () => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const seconds = Math.max(0, Math.ceil(millisecondsRemaining / 1000));
  return (
    <View style={[styles.countdownCard, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
      <View style={[styles.countdownBadge, { backgroundColor: appTheme.colors.gold }]}>
        <Text style={[styles.countdownValue, { color: appTheme.colors.night }]}>{seconds}</Text>
        <Text style={[styles.countdownUnit, { color: appTheme.colors.night }]}>ث</Text>
      </View>
      <View style={styles.countdownCopy}>
        <Text style={[styles.countdownTitle, { color: accentText }]}>جارٍ الاتصال بالغرفة</Text>
        <Text style={[styles.countdownText, { color: appTheme.colors.mintPale }]}>{roomConnectionCountdownCopy(millisecondsRemaining)}</Text>
      </View>
      <TouchableOpacity
        activeOpacity={0.82}
        accessibilityRole="button"
        accessibilityLabel="إلغاء محاولة الاتصال"
        onPress={onCancel}
        style={[
          styles.cancelJoin,
          {
            backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.13)",
            borderWidth: isTactile ? 1 : 0,
            borderColor: appTheme.surfaces.divider,
          },
        ]}
      >
        <Text style={[styles.cancelJoinText, { color: appTheme.colors.cream }]}>إلغاء</Text>
      </TouchableOpacity>
    </View>
  );
}
function JoinSuccessToast({ visible }: { visible: boolean }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(visible ? 1 : 0, { duration: visible ? 240 : 160, easing: Easing.out(Easing.cubic) });
  }, [progress, visible]);
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * -16 }, { scale: 0.96 + progress.value * 0.04 }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.joinSuccessToast,
        {
          backgroundColor: appTheme.surfaces.cardSurfaceElevated,
          borderColor: isTactile ? appTheme.style.cardBorderColor : "transparent",
          borderWidth: isTactile ? 1.5 : 0,
          borderBottomWidth: isTactile ? 3.5 : 0,
        },
        animatedStyle,
      ]}
    >
      <View style={[styles.joinSuccessIcon, isTactile && { backgroundColor: appTheme.tokens.success }]}>
        <Text style={[styles.joinSuccessCheck, { color: isTactile ? appTheme.tokens.primaryText : "#FFFCF5" }]}>✓</Text>
      </View>
      <View style={styles.joinSuccessCopy}>
        <Text style={[styles.joinSuccessTitle, { color: appTheme.colors.cream }]}>تم الانضمام بنجاح</Text>
        <Text style={[styles.joinSuccessText, { color: appTheme.colors.mint }]}>أنت الآن في الغرفة، بانتظار المضيف لبدء المباراة.</Text>
      </View>
    </Animated.View>
  );
}
function RtcHostLobby({ onStart, onLeave }: { onStart: () => void; onLeave: () => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const rtc = useRtcRoom();
  const humans = rtc.members.filter((member) => member.connected && !member.isVirtual).length;
  const canStart = humans >= 2;
  const roomId = rtc.rtcJoinCode ?? (rtc.roomId ? `${rtc.roomId.slice(0, 6)}…${rtc.roomId.slice(-6)}` : "—");
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <FlowProgress current={2} />
      <StepTitle title="غرفة WebRTC جاهزة للمشاركة" text="يستخدم التطبيق قناة بيانات مشفرة بين المتصفحات، ويعرض المضيف رمز الدعوة نفسه." />
      <View
        style={[
          styles.hostStatus,
          {
            backgroundColor: isTactile ? appTheme.chrome.homeCardSolvedBg : "rgba(88,214,141,0.14)",
            borderColor: isTactile ? appTheme.chrome.memberActiveBorder : "rgba(88,214,141,0.26)",
          },
        ]}
      >
        <View style={[styles.hostStatusDot, { backgroundColor: isTactile ? appTheme.colors.slate : "#58D68D" }]} />
        <Text style={[styles.hostStatusText, { color: appTheme.colors.mintPale }]}>{rtc.statusMessage || (canStart ? "التشكيل جاهز لموافقتك" : "بانتظار انضمام لاعب بشري واحد على الأقل")}</Text>
      </View>
      {rtc.roomQrData ? (
        <View style={[styles.qrCard, { backgroundColor: "#FFFCF5" }, isTactile && { borderWidth: 1, borderBottomWidth: 2.5, borderColor: appTheme.style.cardBorderColor }]}>
          <QRCode value={rtc.roomQrData} size={190} color="#3B3028" backgroundColor="#FFFCF5" />
          <Text style={[styles.roomCodeLabel, { color: "#6B5E52" }]}>{rtc.rtcJoinCode ? "رمز الغرفة (أرقام فقط)" : "رمز دعوة WebRTC"}</Text>
          <Text style={[styles.roomCode, { color: "#3B3028" }]}>{roomId}</Text>
          {rtc.rtcJoinCode ? <Text style={[styles.qrHint, { color: "#6B5E52" }]}>شاركه فقط مع لاعبيك</Text> : null}
          <Text style={[styles.qrHint, { color: "#6B5E52" }]}>{ "يمسح اللاعب الرمز كاملًا من شاشة الانضمام أو يصف الوصف يدويًا" }</Text>
        </View>
      ) : <LoadingCard title="يُحضّر رمز الدعوة" text="لحظة من فضلك…" />}
      <SeatPlan members={rtc.members} localSeat={rtc.localSeat} customPartnerName={rtc.rtcCustomPartnerName} partnerChoice={rtc.rtcPartnerChoice} onPartnerChoice={rtc.setRtcPartnerChoice} canKick={rtc.role === "host"} onKickPlayer={rtc.kickPlayer} />
      <Action label={canStart ? "وافق وابدأ المباراة" : "بانتظار لاعب بشري"} hint={canStart ? `سيبدأ اللعب بـ ${humans} لاعبين بشريين` : "يتطلب البدء لاعبين بشريين على الأقل"} onPress={onStart} disabled={!canStart} primary />
      <Back label="إلغاء الغرفة" onPress={onLeave} />
    </ScrollView>
  );
}

function ManualHostLobby({ onStart, onLeave, onScanAnswer, onRefreshOffer }: { onStart: () => void; onLeave: () => void; onScanAnswer: () => void; onRefreshOffer: () => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const rtc = useRtcRoom();
  const humans = rtc.members.filter((member) => member.connected && !member.isVirtual).length;
  const canStart = humans >= 2;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <FlowProgress current={2} />
      <StepTitle title="غرفة دون إنترنت" text="تبادل QR مباشر بين المتصفحات — رمز العرض لضيف واحد، وأنشئ رمزًا جديدًا للضيف التالي." />
      <View
        style={[
          styles.hostStatus,
          {
            backgroundColor: isTactile ? appTheme.chrome.homeCardSolvedBg : "rgba(88,214,141,0.14)",
            borderColor: isTactile ? appTheme.chrome.memberActiveBorder : "rgba(88,214,141,0.26)",
          },
        ]}
      >
        <View style={[styles.hostStatusDot, { backgroundColor: isTactile ? appTheme.colors.slate : "#58D68D" }]} />
        <Text style={[styles.hostStatusText, { color: appTheme.colors.mintPale }]}>{rtc.statusMessage || (canStart ? "التشكيل جاهز لموافقتك" : "بانتظار انضمام لاعب بشري واحد على الأقل")}</Text>
      </View>
      {rtc.manualOfferPayload ? (
        <View style={[styles.qrCard, { backgroundColor: "#FFFCF5" }, isTactile && { borderWidth: 1, borderBottomWidth: 2.5, borderColor: appTheme.style.cardBorderColor }]}>
          <QRCode value={rtc.manualOfferPayload} size={190} color="#3B3028" backgroundColor="#FFFCF5" />
          <Text style={[styles.roomCodeLabel, { color: "#6B5E52" }]}>رمز العرض (لضيف واحد)</Text>
          <Text style={[styles.qrHint, { color: "#6B5E52" }]}>يمسح الضيف هذا الرمز، ثم تمسح أنت جوابه بالزر أدناه</Text>
        </View>
      ) : <LoadingCard title="يُحضّر رمز الدعوة" text="لحظة من فضلك…" />}
      <Action label="مسح جواب الضيف" hint="افتح الكاميرا واقرأ رمز الجواب" onPress={onScanAnswer} />
      <Action label="رمز جديد لضيف آخر" hint="بعد دخول الضيف الحالي" onPress={onRefreshOffer} />
      <SeatPlan members={rtc.members} localSeat={rtc.localSeat} customPartnerName={rtc.rtcCustomPartnerName} partnerChoice={rtc.rtcPartnerChoice} onPartnerChoice={rtc.setRtcPartnerChoice} canKick={rtc.role === "host"} onKickPlayer={rtc.kickPlayer} />
      <Action label={canStart ? "وافق وابدأ المباراة" : "بانتظار لاعب بشري"} hint={canStart ? `سيبدأ اللعب بـ ${humans} لاعبين بشريين` : "يتطلب البدء لاعبين بشريين على الأقل"} onPress={onStart} disabled={!canStart} primary />
      <Back label="إلغاء الغرفة" onPress={onLeave} />
    </ScrollView>
  );
}

function RtcClientLobby({ onLeave }: { onLeave: () => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const rtc = useRtcRoom();
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <FlowProgress current={2} />
      <StepTitle title="تم الانضمام عبر WebRTC" text={rtc.statusMessage || "تم فتح قناة البيانات، وبانتظار موافقة المضيف وبدء المباراة."} />
      <SeatPlan members={rtc.members} localSeat={rtc.localSeat} customPartnerName={rtc.rtcCustomPartnerName} partnerChoice={rtc.rtcPartnerChoice} onPartnerChoice={rtc.setRtcPartnerChoice} />
      <View style={[styles.waitingCard, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
        <ActivityIndicator color={appTheme.colors.gold} />
        <Text style={[styles.waitingText, { color: accentText }]}>{rtc.statusMessage || "بانتظار موافقة المضيف وبدء المباراة"}</Text>
      </View>
      <Back label="مغادرة الغرفة" onPress={onLeave} />
    </ScrollView>
  );
}

function RtcBuildNotice({ message }: { message: string | null }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  return (
    <View style={[styles.warning, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
      <Text style={[styles.warningTitle, { color: accentText }]}>غرفة WebRTC داخل PWA</Text>
      <Text style={[styles.warningText, { color: appTheme.colors.cream }]}>{message || "يتم تجهيز قناة بيانات آمنة عبر الإشارة."}</Text>
    </View>
  );
}

function NativeBuildNotice() {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  return (
    <View style={[styles.warning, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
      <Text style={[styles.warningTitle, { color: accentText }]}>يلزم بناء أصلي</Text>
      <Text style={[styles.warningText, { color: appTheme.colors.cream }]}>الاتصال بين الهواتف يعمل في نسخة Android أو iPhone المبنية، وليس داخل معاينة الويب.</Text>
    </View>
  );
}
function FlowProgress({ current }: { current: 1 | 2 }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  return (
    <View style={styles.flowProgress} accessibilityLabel={`الخطوة ${current} من خطوتين`}>
      <View style={[styles.flowStep, styles.flowStepActive, { backgroundColor: appTheme.colors.gold, borderColor: appTheme.colors.gold }]}>
        <Text style={[styles.flowStepText, styles.flowStepTextActive, { color: appTheme.colors.night }]}>١</Text>
      </View>
      <View style={[styles.flowLine, { backgroundColor: appTheme.surfaces.divider }, current === 2 && [styles.flowLineActive, { backgroundColor: appTheme.colors.gold }]]} />
      <View
        style={[
          styles.flowStep,
          {
            backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.16)",
            borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.25)",
          },
          current === 2 && [styles.flowStepActive, { backgroundColor: appTheme.colors.gold, borderColor: appTheme.colors.gold }],
        ]}
      >
        <Text style={[styles.flowStepText, { color: appTheme.colors.mintPale }, current === 2 && [styles.flowStepTextActive, { color: appTheme.colors.night }]]}>٢</Text>
      </View>
      <Text style={[styles.flowLabel, { color: appTheme.colors.mint }]}>{current === 1 ? "أنشئ الغرفة" : "شارك وانضم"}</Text>
    </View>
  );
}
function StepTitle({ title, text }: { title: string; text: string }) {
  const appTheme = useAppTheme();
  return (
    <View style={styles.stepTitle}>
      <Text style={[styles.stepTitleText, { color: appTheme.colors.cream }]}>{title}</Text>
      <Text style={[styles.stepText, { color: appTheme.colors.mint }]}>{text}</Text>
    </View>
  );
}
function Label({ text }: { text: string }) {
  const appTheme = useAppTheme();
  return <Text style={[styles.label, { color: appTheme.colors.mintPale }]}>{text}</Text>;
}
function Back({ onPress, label = "عودة" }: { onPress: () => void; label?: string }) {
  const appTheme = useAppTheme();
  return (
    <TouchableOpacity activeOpacity={0.82} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.back}>
      <Text style={[styles.backText, { color: appTheme.colors.mintPale }]}>{label}</Text>
    </TouchableOpacity>
  );
}
function Action({ label, hint, onPress, disabled, primary = false, loading = false }: { label: string; hint: string; onPress: () => void; disabled?: boolean; primary?: boolean; loading?: boolean }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  return (
    <TouchableOpacity
      activeOpacity={0.82}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint || undefined}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: loading }}
      onPress={onPress}
      style={[
        styles.action,
        {
          backgroundColor: isTactile ? appTheme.surfaces.cardSurface : APP_COLORS.cream,
          borderColor: isTactile ? appTheme.style.cardBorderColor : "transparent",
          borderWidth: isTactile ? 1.5 : 0,
          borderBottomWidth: isTactile ? 3.5 : 0,
        },
        primary && [
          styles.actionPrimary,
          {
            backgroundColor: appTheme.colors.gold,
            borderColor: isTactile ? appTheme.style.cardBorderColor : "transparent",
          },
        ],
        (disabled || loading) && styles.actionDisabled,
      ]}
    >
      <View>
        <Text
          style={[
            styles.actionLabel,
            { color: isTactile ? appTheme.colors.cream : APP_COLORS.ink },
            primary && [styles.actionLabelPrimary, { color: appTheme.colors.night }],
          ]}
        >
          {label}
        </Text>
        {hint ? (
          <Text
            style={[
              styles.actionHint,
              { color: isTactile ? appTheme.colors.mint : APP_COLORS.slate },
              primary && [styles.actionHintPrimary, { color: isTactile ? "rgba(255,253,249,0.88)" : "#315241" }],
            ]}
          >
            {hint}
          </Text>
        ) : null}
      </View>
      {loading ? (
        <ActivityIndicator color={primary ? appTheme.colors.night : (isTactile ? appTheme.colors.cream : APP_COLORS.ink)} />
      ) : (
        <Text
          style={[
            styles.actionArrow,
            { color: isTactile ? appTheme.colors.cream : APP_COLORS.ink },
            primary && [styles.actionArrowPrimary, { color: appTheme.colors.night }],
          ]}
        >
          ‹
        </Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: { flex: 1, backgroundColor: "#04140E" },
  page: { flex: 1, backgroundColor: APP_COLORS.ink, direction: "ltr" },
  header: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 16, flexDirection: arabicRow(), justifyContent: "space-between", alignItems: "flex-start", borderBottomWidth: 1, borderColor: "rgba(255,248,231,0.15)" },
  title: { color: APP_COLORS.cream, fontSize: 23, fontWeight: "900", writingDirection: "rtl" },
  subtitle: { color: APP_COLORS.mint, marginTop: 5, fontSize: 12, writingDirection: "rtl" },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  closeText: { color: APP_COLORS.cream, fontSize: 25, lineHeight: 29 },
  content: { padding: 22, paddingBottom: 28, gap: 12 },
  hero: { backgroundColor: APP_COLORS.pine, borderRadius: 24, padding: 22, alignItems: "center", borderWidth: 1, borderColor: "rgba(227,179,65,0.32)", marginBottom: 4 },
  heroIcon: { color: APP_COLORS.gold, fontSize: 42, lineHeight: 46 },
  heroTitle: { color: APP_COLORS.cream, fontWeight: "900", fontSize: 20, marginTop: 5, writingDirection: "rtl" },
  heroText: { color: APP_COLORS.mintPale, textAlign: "center", marginTop: 8, lineHeight: 21, writingDirection: "rtl" },
  networkReady: { minHeight: 46, paddingHorizontal: 14, borderRadius: 14, backgroundColor: "rgba(88,214,141,0.14)", flexDirection: arabicRow(), alignItems: "center", gap: 9, borderWidth: 1, borderColor: "rgba(88,214,141,0.24)" },
  networkDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#58D68D" },
  networkReadyText: { color: APP_COLORS.mintPale, flex: 1, textAlign: "right", fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  action: { minHeight: 70, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 12, backgroundColor: APP_COLORS.cream, flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between" },
  actionPrimary: { backgroundColor: APP_COLORS.gold }, actionDisabled: { opacity: 0.48 },
  actionLabel: { color: APP_COLORS.ink, fontSize: 17, fontWeight: "900", writingDirection: "rtl" }, actionLabelPrimary: { color: APP_COLORS.moss },
  actionHint: { color: APP_COLORS.slate, fontSize: 12, marginTop: 3, writingDirection: "rtl" }, actionHintPrimary: { color: "#315241" },
  actionArrow: { color: APP_COLORS.ink, fontSize: 32, lineHeight: 33 }, actionArrowPrimary: { color: APP_COLORS.moss },
  note: { marginTop: 8, padding: 16, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.07)" }, noteTitle: { color: APP_COLORS.goldPale, fontSize: 13, fontWeight: "900", writingDirection: "rtl" }, noteText: { color: APP_COLORS.mintPale, marginTop: 5, lineHeight: 19, fontSize: 12, writingDirection: "rtl" },
  flowProgress: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "flex-end", gap: 7, minHeight: 28 },
  flowStep: { width: 25, height: 25, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.16)", borderWidth: 1, borderColor: "rgba(255,248,231,0.25)" },
  flowStepActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.gold },
  flowStepText: { color: APP_COLORS.mintPale, fontSize: 12, fontWeight: "900" },
  flowStepTextActive: { color: APP_COLORS.moss },
  flowLine: { width: 28, height: 2, borderRadius: 2, backgroundColor: "rgba(255,248,231,0.22)" },
  flowLineActive: { backgroundColor: APP_COLORS.gold },
  flowLabel: { color: APP_COLORS.mint, fontSize: 12, fontWeight: "800", marginRight: 2, writingDirection: "rtl" },
  stepTitle: { marginBottom: 8, alignItems: "flex-end" }, stepTitleText: { color: APP_COLORS.cream, fontSize: 21, fontWeight: "900", writingDirection: "rtl" }, stepText: { color: APP_COLORS.mint, textAlign: "right", lineHeight: 20, marginTop: 4, writingDirection: "rtl" }, label: { color: APP_COLORS.mintPale, fontWeight: "800", writingDirection: "rtl", textAlign: "right", marginTop: 2 }, fieldHint: { color: "#8FA69A", textAlign: "right", marginTop: -7, fontSize: 11, writingDirection: "rtl" },
  input: { backgroundColor: APP_COLORS.cream, color: APP_COLORS.moss, minHeight: 54, borderRadius: 14, paddingHorizontal: 15, fontSize: 16 }, codeInput: { minHeight: 54, fontSize: 22, fontWeight: "900", letterSpacing: 4, textAlign: "center", writingDirection: "ltr", color: APP_COLORS.ink }, descriptorInput: { minHeight: 54, fontSize: 12, textAlign: "left", writingDirection: "ltr", color: APP_COLORS.ink },
  back: { alignItems: "center", paddingVertical: 12 }, backText: { color: APP_COLORS.mintPale, fontWeight: "800", writingDirection: "rtl" },
  hostStatus: { paddingHorizontal: 14, paddingVertical: 11, borderRadius: 14, backgroundColor: "rgba(88,214,141,0.14)", flexDirection: arabicRow(), alignItems: "center", gap: 9, borderWidth: 1, borderColor: "rgba(88,214,141,0.26)" }, hostStatusDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#58D68D" }, hostStatusText: { color: APP_COLORS.mintPale, flex: 1, textAlign: "right", fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  qrCard: { alignItems: "center", backgroundColor: APP_COLORS.cream, padding: 20, borderRadius: 24, gap: 8 }, roomCodeLabel: { color: APP_COLORS.slate, fontSize: 11, fontWeight: "800", writingDirection: "rtl" }, roomCode: { color: APP_COLORS.ink, fontSize: 30, fontWeight: "900", letterSpacing: 4 }, qrHint: { color: APP_COLORS.slate, fontSize: 12, writingDirection: "rtl" }, manualDetails: { width: "100%", marginTop: 10, borderRadius: 12, padding: 10, backgroundColor: "rgba(0,0,0,0.06)", gap: 2 }, manualDetailsTitle: { color: APP_COLORS.ink, fontSize: 11, fontWeight: "900", writingDirection: "rtl" }, manualDetailsText: { color: APP_COLORS.ink, fontSize: 12, fontWeight: "700", writingDirection: "rtl" },
  membersCard: { backgroundColor: "rgba(255,255,255,0.08)", padding: 15, borderRadius: 18, gap: 9 }, memberHeader: { flexDirection: arabicRow(), justifyContent: "space-between", marginBottom: 2 }, membersTitle: { color: APP_COLORS.cream, fontWeight: "900", writingDirection: "rtl" }, memberCount: { color: APP_COLORS.gold, fontWeight: "900" }, memberRow: { flexDirection: arabicRow(), alignItems: "center", gap: 9 }, memberDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#788F84" }, memberDotOnline: { backgroundColor: "#58D68D" }, memberDotVirtual: { backgroundColor: APP_COLORS.gold }, memberName: { color: APP_COLORS.cream, flex: 1, writingDirection: "rtl", textAlign: "right" }, memberSeat: { color: APP_COLORS.mint, fontSize: 11, writingDirection: "rtl" }, kickBtn: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: APP_COLORS.danger, backgroundColor: APP_COLORS.dangerSoft }, kickBtnText: { color: APP_COLORS.danger, fontSize: 11, fontWeight: "800", writingDirection: "rtl" }, seatBlock: { gap: 5, paddingVertical: 3 }, virtualCopy: { paddingRight: 18, gap: 6 }, virtualHint: { color: APP_COLORS.goldPale, fontSize: 11, writingDirection: "rtl", textAlign: "right" }, personaPicker: { flexDirection: arabicRow(), flexWrap: "wrap", justifyContent: "flex-start" }, personaChip: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: "rgba(255,248,231,0.12)", borderWidth: 1, borderColor: "rgba(255,248,231,0.2)", margin: 3 }, personaChipSelected: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.goldPale }, personaChipText: { color: APP_COLORS.mintPale, fontSize: 11, fontWeight: "800", writingDirection: "rtl" }, personaChipTextSelected: { color: APP_COLORS.moss }, waitingCard: { minHeight: 62, borderRadius: 16, backgroundColor: "rgba(227,179,65,0.12)", padding: 13, flexDirection: arabicRow(), alignItems: "center", gap: 12, borderWidth: 1, borderColor: "rgba(227,179,65,0.26)" }, waitingText: { color: APP_COLORS.goldPale, flex: 1, fontWeight: "800", writingDirection: "rtl", textAlign: "right" },
  error: { backgroundColor: "rgba(185,28,28,0.35)", padding: 14, borderRadius: 15, borderWidth: 1, borderColor: "rgba(255,229,225,0.42)", gap: 5 }, errorTitle: { color: "#FFE5E1", fontWeight: "900", writingDirection: "rtl", textAlign: "right" }, errorText: { color: "#FFE5E1", lineHeight: 19, writingDirection: "rtl", textAlign: "right" }, errorAction: { alignSelf: "flex-end", marginTop: 5, backgroundColor: "#FFE5E1", paddingHorizontal: 13, paddingVertical: 8, borderRadius: 11 }, errorActionText: { color: "#8F1D1D", fontWeight: "900", writingDirection: "rtl" },
  saveNameCard: { marginHorizontal: 22, marginTop: 12, padding: 15, borderRadius: 16, backgroundColor: "rgba(227,179,65,0.14)", borderWidth: 1, borderColor: "rgba(227,179,65,0.45)", gap: 7 }, saveNameTitle: { color: APP_COLORS.goldPale, fontWeight: "900", writingDirection: "rtl", textAlign: "right" }, saveNameText: { color: APP_COLORS.cream, fontSize: 12, lineHeight: 19, writingDirection: "rtl", textAlign: "right" }, saveNameRow: { flexDirection: arabicRow(), gap: 9, marginTop: 4 }, saveNamePrimary: { flex: 1, alignItems: "center", paddingVertical: 11, borderRadius: 12, backgroundColor: APP_COLORS.gold }, saveNamePrimaryText: { color: APP_COLORS.moss, fontWeight: "900", writingDirection: "rtl" }, saveNameGhost: { flex: 1, alignItems: "center", paddingVertical: 11, borderRadius: 12, backgroundColor: "rgba(255,248,231,0.13)" }, saveNameGhostText: { color: APP_COLORS.cream, fontWeight: "900", writingDirection: "rtl" },
  warning: { backgroundColor: "rgba(227,179,65,0.18)", margin: 16, padding: 13, borderRadius: 14, borderWidth: 1, borderColor: "rgba(227,179,65,0.5)" }, warningTitle: { color: APP_COLORS.goldPale, fontWeight: "900", writingDirection: "rtl", textAlign: "right" }, warningText: { color: APP_COLORS.cream, fontSize: 12, marginTop: 4, lineHeight: 18, writingDirection: "rtl", textAlign: "right" },
  choiceDivider: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 3 }, choiceLine: { height: 1, flex: 1, backgroundColor: "rgba(255,248,231,0.2)" }, choiceText: { color: APP_COLORS.mint, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  discovery: { backgroundColor: "rgba(56,189,248,0.14)", padding: 13, borderRadius: 14 }, discoveryTitle: { color: "#D9F5FF", fontWeight: "900", writingDirection: "rtl", textAlign: "right", marginBottom: 6 },
  discoveredItem: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", backgroundColor: "rgba(56,189,248,0.18)", padding: 12, borderRadius: 12, marginTop: 6, borderWidth: 1, borderColor: "rgba(56,189,248,0.3)" },
  discoveredItemInfo: { flex: 1 },
  discoveredItemName: { color: "#D9F5FF", fontWeight: "900", fontSize: 14, writingDirection: "rtl", textAlign: "right" },
  discoveredItemCode: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "800", marginTop: 2, writingDirection: "rtl", textAlign: "right" },
  discoveredItemBtn: { color: APP_COLORS.cream, fontWeight: "900", fontSize: 13, backgroundColor: APP_COLORS.ink, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  loadingCard: { minHeight: 66, borderRadius: 16, backgroundColor: "rgba(227,179,65,0.12)", padding: 13, flexDirection: arabicRow(), alignItems: "center", gap: 12, borderWidth: 1, borderColor: "rgba(227,179,65,0.26)" }, loadingCopy: { flex: 1, alignItems: "flex-end" }, loadingTitle: { color: APP_COLORS.goldPale, fontWeight: "900", writingDirection: "rtl" }, loadingText: { color: APP_COLORS.mintPale, fontSize: 12, marginTop: 3, writingDirection: "rtl", textAlign: "right" },
  scannerPage: { flex: 1, overflow: "hidden" }, camera: { flex: 1 }, scannerShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center", paddingHorizontal: 28 }, scannerHeaderCopy: { position: "absolute", top: 22, alignItems: "center", paddingHorizontal: 22 }, scannerEyebrow: { color: APP_COLORS.goldPale, fontWeight: "900", fontSize: 11, letterSpacing: 0.7, writingDirection: "rtl" }, scannerTitle: { color: APP_COLORS.cream, fontWeight: "900", fontSize: 19, marginTop: 5, textAlign: "center", writingDirection: "rtl" }, scannerHint: { color: APP_COLORS.mintPale, fontSize: 12, textAlign: "center", lineHeight: 18, marginTop: 6, writingDirection: "rtl", maxWidth: 290 }, scanBox: { width: 242, height: 242, borderRadius: 28, borderWidth: 2, borderColor: "rgba(227,179,65,0.72)", alignItems: "center", justifyContent: "center", overflow: "hidden" }, scanCorner: { position: "absolute", width: 38, height: 38, borderColor: APP_COLORS.goldPale }, scanCornerTopRight: { top: -2, right: -2, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 22 }, scanCornerTopLeft: { top: -2, left: -2, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 22 }, scanCornerBottomRight: { bottom: -2, right: -2, borderBottomWidth: 5, borderRightWidth: 5, borderBottomRightRadius: 22 }, scanCornerBottomLeft: { bottom: -2, left: -2, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 22 }, scannerLoading: { backgroundColor: "rgba(14,59,46,0.86)", paddingVertical: 12, paddingHorizontal: 18, borderRadius: 14, alignItems: "center", gap: 7 }, scannerLoadingText: { color: APP_COLORS.cream, fontWeight: "800", fontSize: 12, writingDirection: "rtl" }, scannerStatus: { position: "absolute", bottom: 106, minHeight: 36, paddingHorizontal: 13, borderRadius: 18, backgroundColor: "rgba(14,59,46,0.8)", borderWidth: 1, borderColor: "rgba(255,248,231,0.24)", flexDirection: arabicRow(), alignItems: "center", gap: 7 }, scannerStatusReady: { borderColor: "rgba(88,214,141,0.52)", backgroundColor: "rgba(14,59,46,0.86)" }, scannerStatusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: APP_COLORS.goldPale }, scannerStatusDotReady: { backgroundColor: "#58D68D" }, scannerStatusText: { color: APP_COLORS.cream, fontSize: 12, fontWeight: "800", writingDirection: "rtl" }, scannerHelp: { position: "absolute", bottom: 78, color: APP_COLORS.mintPale, fontSize: 11, textAlign: "center", writingDirection: "rtl" }, scannerBack: { position: "absolute", bottom: 20, backgroundColor: APP_COLORS.cream, paddingHorizontal: 30, paddingVertical: 13, borderRadius: 18 }, scannerBackText: { color: APP_COLORS.ink, fontWeight: "900", writingDirection: "rtl" },
  countdownCard: { minHeight: 82, borderRadius: 18, backgroundColor: "rgba(227,179,65,0.14)", padding: 12, flexDirection: arabicRow(), alignItems: "center", gap: 11, borderWidth: 1, borderColor: "rgba(227,179,65,0.4)" }, countdownBadge: { width: 50, height: 50, borderRadius: 25, backgroundColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center", flexDirection: "row" }, countdownValue: { color: APP_COLORS.moss, fontSize: 22, fontWeight: "900" }, countdownUnit: { color: "#315241", fontSize: 11, marginTop: 8, marginLeft: 2, fontWeight: "900" }, countdownCopy: { flex: 1, alignItems: "flex-end" }, countdownTitle: { color: APP_COLORS.goldPale, fontWeight: "900", writingDirection: "rtl" }, countdownText: { color: APP_COLORS.mintPale, marginTop: 3, fontSize: 12, writingDirection: "rtl", textAlign: "right" }, cancelJoin: { borderRadius: 11, paddingHorizontal: 10, paddingVertical: 9, backgroundColor: "rgba(255,248,231,0.13)" }, cancelJoinText: { color: APP_COLORS.cream, fontWeight: "900", fontSize: 12, writingDirection: "rtl" },
  joinSuccessToast: { position: "absolute", top: 18, left: 18, right: 18, zIndex: 20, elevation: 20, borderRadius: 20, padding: 14, backgroundColor: APP_COLORS.cream, flexDirection: arabicRow(), alignItems: "center", gap: 11, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 7 } }, joinSuccessIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#1E8F61", alignItems: "center", justifyContent: "center" }, joinSuccessCheck: { color: APP_COLORS.cream, fontSize: 23, fontWeight: "900", lineHeight: 27 }, joinSuccessCopy: { flex: 1, alignItems: "flex-end" }, joinSuccessTitle: { color: APP_COLORS.ink, fontSize: 16, fontWeight: "900", writingDirection: "rtl" }, joinSuccessText: { color: APP_COLORS.slate, marginTop: 2, fontSize: 12, lineHeight: 18, textAlign: "right", writingDirection: "rtl" },
  pressed: { transform: [{ scale: 0.965 }], opacity: 0.82, elevation: 1, shadowOpacity: 0.06, shadowRadius: 1, shadowOffset: { width: 0, height: 1 } },
});
