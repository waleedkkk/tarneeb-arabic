import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { fetchGeoCountryIso } from "@/lib/_core/api";
import {
  detectDeviceCountryIso,
  filterCountryCodes,
  findCountryByIso,
  type CountryCallingCode,
} from "@/lib/tarneeb/country-codes";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { WEB_MODAL_SHEET_FRAME, WEB_SAFE_MODAL_ANIMATION } from "@/lib/tarneeb/viewport-width";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import type { AccountController } from "@/hooks/useAccountController";
import { useWebModalEscape } from "@/hooks/useWebModalEscape";

export type MembershipAuthMode = "register" | "login" | "change-password";

interface MembershipAuthSheetProps {
  visible: boolean;
  initialMode: MembershipAuthMode;
  controller: AccountController;
  onClose: () => void;
  onSuccess?: () => void;
  /** عند التعطيل من لوحة الإدارة يُخفى تبويب إنشاء الحساب. */
  registrationEnabled?: boolean;
}

export function MembershipAuthSheet({
  visible,
  initialMode,
  controller,
  onClose,
  onSuccess,
  registrationEnabled = true,
}: MembershipAuthSheetProps) {
  useWebModalEscape(visible, onClose);
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const inputThemeStyle = {
    color: appTheme.colors.cream,
    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.07)",
    borderColor: isTactile ? appTheme.style.cardBorderColor : "rgba(255,248,231,0.22)",
    borderWidth: isTactile ? 1.5 : 1,
  };
  const { config: remoteConfig } = useRemoteGameConfig();
  const authPolicy = remoteConfig.ui.authPolicy;
  const [mode, setMode] = useState<MembershipAuthMode>(initialMode);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [countryTouched, setCountryTouched] = useState(false);
  const [countryIso, setCountryIso] = useState<string>(() =>
    detectDeviceCountryIso({ fallbackIso: authPolicy.fallbackCountryIso }),
  );

  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCountry: CountryCallingCode = useMemo(
    () => findCountryByIso(countryIso),
    [countryIso],
  );
  const filteredCountries = useMemo(
    () => filterCountryCodes(countrySearch),
    [countrySearch],
  );

  useEffect(() => {
    if (!visible) return;
    setMode(initialMode);
    setPickerOpen(false);
    setCountrySearch("");
    setError(null);
    setPassword("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    if (!displayName && controller.snapshot.profile?.name && controller.snapshot.profile.name !== "لاعب طرنيب") {
      setDisplayName(controller.snapshot.profile.name);
    }
    if (!countryTouched) {
      const localDetected = detectDeviceCountryIso({ fallbackIso: authPolicy.fallbackCountryIso });
      setCountryIso(localDetected);
      let cancelled = false;
      void fetchGeoCountryIso().then((serverIso) => {
        if (!cancelled && serverIso && !countryTouched) {
          setCountryIso(
            detectDeviceCountryIso({
              serverCountryIso: serverIso,
              fallbackIso: authPolicy.fallbackCountryIso,
            }),
          );
        }
      });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [
    visible,
    initialMode,
    controller.snapshot.profile?.name,
    countryTouched,
    displayName,
    authPolicy.fallbackCountryIso,
  ]);

  // عند إيقاف التسجيل من الإدارة لا يبقى وضع إنشاء الحساب متاحاً.
  useEffect(() => {
    if (!registrationEnabled && mode === "register") setMode("login");
  }, [registrationEnabled, mode]);

  const busy =
    controller.pendingAction === "register" ||
    controller.pendingAction === "login" ||
    controller.pendingAction === "password";

  const handleSubmit = async () => {
    setError(null);
    if (mode === "register") {
      const result = await controller.register({
        username: username.trim(),
        name: displayName.trim() || username.trim(),
        email: authPolicy.emailRequirement === "hidden" ? "" : email.trim(),
        phone: authPolicy.phoneRequirement === "hidden" ? "" : phone.trim(),
        phoneCountryCode: selectedCountry.iso,
        phoneDialCode: selectedCountry.dialCode,
        password,
      });
      if (result.ok) {
        onSuccess?.();
        onClose();
      } else setError(result.error);
      return;
    }

    if (mode === "login") {
      const result = await controller.loginWithCredentials({
        identifier: identifier.trim(),
        password,
        phoneDialCode: selectedCountry.dialCode,
      });
      if (result.ok) {
        onSuccess?.();
        onClose();
      } else setError(result.error);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("تأكيد كلمة المرور الجديدة غير متطابق.");
      return;
    }
    const result = await controller.changePassword({
      currentPassword,
      newPassword,
    });
    if (result.ok) onClose();
    else setError(result.error);
  };

  if (!visible) return null;

  return (
    <Modal transparent visible={visible} animationType={WEB_SAFE_MODAL_ANIMATION} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalRoot}>
        <Pressable accessibilityLabel="إغلاق نافذة الحساب" onPress={onClose} style={[styles.backdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]} />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: appTheme.chrome.modalSheetBg,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
              borderTopWidth: isTactile ? 2 : 1.5,
            },
            WEB_MODAL_SHEET_FRAME,
          ]}
        >
          <View style={[styles.sheetHandle, { backgroundColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.accentBorder }]} />

          {pickerOpen ? (
            <>
              <View style={styles.pickerHeader}>
                <Text style={[styles.sheetTitle, { color: appTheme.colors.cream }]}>اختر مقدمة الدولة</Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="رجوع لنموذج التسجيل"
                  onPress={() => setPickerOpen(false)}
                  style={[
                    styles.backChip,
                    {
                      backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.1)",
                      borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.22)",
                    },
                  ]}
                >
                  <Text style={[styles.backChipText, { color: appTheme.colors.cream }]}>رجوع</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                accessibilityLabel="البحث عن الدولة أو المقدمة"
                value={countrySearch}
                onChangeText={setCountrySearch}
                placeholder="ابحث باسم الدولة أو المقدمة (مثل: فلسطين أو 970)"
                placeholderTextColor={appTheme.colors.mint}
                style={[styles.inputRtl, inputThemeStyle, { color: appTheme.colors.cream }]}
              />
              <ScrollView keyboardShouldPersistTaps="handled" style={styles.countryList}>
                {filteredCountries.map((item) => {
                  const active = item.iso === selectedCountry.iso;
                  return (
                    <TouchableOpacity
                      key={item.iso}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${item.nameAr} ${item.dialCode}`}
                      onPress={() => {
                        setCountryIso(item.iso);
                        setCountryTouched(true);
                        setPickerOpen(false);
                      }}
                      style={[
                        styles.countryRow,
                        { borderBottomColor: appTheme.surfaces.divider },
                        active && [
                          styles.countryRowActive,
                          { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.colors.gold },
                        ],
                      ]}
                    >
                      <Text style={styles.countryFlag}>{item.flag}</Text>
                      <Text style={[styles.countryName, { color: appTheme.colors.cream }]} numberOfLines={1}>{item.nameAr}</Text>
                      <Text style={[styles.countryDial, { color: accentText }]}>{item.dialCode}</Text>
                    </TouchableOpacity>
                  );
                })}
                {filteredCountries.length === 0 && (
                  <Text style={[styles.emptyCountry, { color: appTheme.colors.mint }]}>لم يُعثر على دولة مطابقة.</Text>
                )}
              </ScrollView>
            </>
          ) : (
            <>
              <View style={styles.headerRow}>
                <Text style={[styles.sheetTitle, { color: appTheme.colors.cream }]}>
                  {mode === "register"
                    ? "إنشاء حساب جديد"
                    : mode === "login"
                      ? "تسجيل الدخول"
                      : "تغيير كلمة المرور"}
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="إغلاق"
                  onPress={onClose}
                  style={[
                    styles.closeBtn,
                    {
                      backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.1)",
                      borderWidth: isTactile ? 1 : 0,
                      borderColor: appTheme.surfaces.divider,
                    },
                  ]}
                >
                  <Text style={[styles.closeBtnText, { color: appTheme.colors.cream }]}>×</Text>
                </TouchableOpacity>
              </View>

              {mode !== "change-password" && (
                <View
                  style={[
                    styles.modeTabs,
                    {
                      backgroundColor: appTheme.surfaces.segmentedTrack,
                      borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.12)",
                    },
                  ]}
                >
                  {registrationEnabled ? (
                    <TouchableOpacity
                      accessibilityRole="tab"
                      accessibilityState={{ selected: mode === "register" }}
                      onPress={() => {
                        setMode("register");
                        setError(null);
                      }}
                      style={[
                        styles.modeTab,
                        mode === "register" && [styles.modeTabActive, { backgroundColor: appTheme.colors.gold }],
                      ]}
                    >
                      <Text
                        style={[
                          styles.modeTabText,
                          { color: appTheme.colors.mintPale },
                          mode === "register" && [styles.modeTabTextActive, { color: appTheme.colors.night }],
                        ]}
                      >
                        إنشاء حساب
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    accessibilityRole="tab"
                    accessibilityState={{ selected: mode === "login" }}
                    onPress={() => {
                      setMode("login");
                      setError(null);
                    }}
                    style={[
                      styles.modeTab,
                      mode === "login" && [styles.modeTabActive, { backgroundColor: appTheme.colors.gold }],
                    ]}
                  >
                    <Text
                      style={[
                        styles.modeTabText,
                        { color: appTheme.colors.mintPale },
                        mode === "login" && [styles.modeTabTextActive, { color: appTheme.colors.night }],
                      ]}
                    >
                      تسجيل الدخول
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.formContent}>
                {mode === "register" && !registrationEnabled ? (
                  <Text style={[styles.formLead, { color: appTheme.colors.mint }]}>تم إيقاف تسجيل الحسابات الجديدة مؤقتًا من الإدارة.</Text>
                ) : null}
                {mode === "register" && registrationEnabled && (
                  <>
                    <Text style={[styles.formLead, { color: appTheme.colors.mint }]}>
                      {authPolicy.postRegisterWelcomeNote.trim() ||
                        "احفظ تقدّمك وشركاءك المخصصين وتنافس في قائمة المتصدرين عبر جميع أجهزتك."}
                    </Text>

                    <Text style={[styles.fieldLabel, { color: accentText }]}>اسم المستخدم *</Text>
                    <TextInput
                      accessibilityLabel="اسم المستخدم"
                      value={username}
                      onChangeText={setUsername}
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={24}
                      placeholder="مثال: abu_ahmed"
                      placeholderTextColor={appTheme.colors.mint}
                      style={[styles.inputLtr, inputThemeStyle, { color: appTheme.colors.cream }]}
                    />

                    <Text style={[styles.fieldLabel, { color: accentText }]}>الاسم المعروض في المجلس</Text>
                    <TextInput
                      accessibilityLabel="الاسم المعروض"
                      value={displayName}
                      onChangeText={setDisplayName}
                      maxLength={30}
                      placeholder="اختياري — يُستخدم اسم المستخدم افتراضيًا"
                      placeholderTextColor={appTheme.colors.mint}
                      style={[styles.inputRtl, inputThemeStyle, { color: appTheme.colors.cream }]}
                    />

                    {authPolicy.emailRequirement !== "hidden" ? (
                      <>
                        <Text style={[styles.fieldLabel, { color: accentText }]}>
                          {authPolicy.emailRequirement === "required"
                            ? "البريد الإلكتروني *"
                            : "البريد الإلكتروني (اختياري)"}
                        </Text>
                        <TextInput
                          accessibilityLabel="البريد الإلكتروني"
                          value={email}
                          onChangeText={setEmail}
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardType="email-address"
                          maxLength={254}
                          placeholder="name@example.com"
                          placeholderTextColor={appTheme.colors.mint}
                          style={[styles.inputLtr, inputThemeStyle, { color: appTheme.colors.cream }]}
                        />
                      </>
                    ) : null}

                    {authPolicy.phoneRequirement !== "hidden" ? (
                      <>
                        <Text style={[styles.fieldLabel, { color: accentText }]}>
                          {authPolicy.phoneRequirement === "required"
                            ? "رقم الهاتف *"
                            : "رقم الهاتف (اختياري)"}
                        </Text>
                        <View style={styles.phoneRow}>
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={`مقدمة الدولة ${selectedCountry.nameAr} ${selectedCountry.dialCode}`}
                            activeOpacity={0.82}
                            onPress={() => setPickerOpen(true)}
                            style={[
                              styles.countryPickerBtn,
                              {
                                backgroundColor: appTheme.surfaces.accentSoft,
                                borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
                                borderWidth: isTactile ? 1.5 : 1,
                              },
                            ]}
                          >
                            <Text style={styles.countryPickerFlag}>{selectedCountry.flag}</Text>
                            <Text style={[styles.countryPickerCode, { color: accentText }]}>{selectedCountry.dialCode}</Text>
                            <Text style={[styles.countryPickerCaret, { color: accentText }]}>▾</Text>
                          </TouchableOpacity>
                          <TextInput
                            accessibilityLabel="رقم الهاتف"
                            value={phone}
                            onChangeText={setPhone}
                            keyboardType="phone-pad"
                            maxLength={20}
                            placeholder={selectedCountry.example}
                            placeholderTextColor={appTheme.colors.mint}
                            style={[styles.inputLtr, styles.phoneInput, inputThemeStyle, { color: appTheme.colors.cream }]}
                          />
                        </View>
                        <Text style={[styles.fieldHint, { color: appTheme.colors.mint }]}>
                          تم اختيار مقدمة {selectedCountry.nameAr} ({selectedCountry.dialCode}) تلقائيًا — يمكنك تغييرها بالضغط عليها.
                        </Text>
                      </>
                    ) : null}

                    <Text style={[styles.fieldLabel, { color: accentText }]}>كلمة المرور *</Text>
                    <View style={styles.passwordWrap}>
                      <TextInput
                        accessibilityLabel="كلمة المرور"
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        maxLength={128}
                        placeholder={`${authPolicy.minPasswordLength} أحرف على الأقل`}
                        placeholderTextColor={appTheme.colors.mint}
                        style={[styles.inputLtr, styles.passwordInput, inputThemeStyle, { color: appTheme.colors.cream }]}
                      />
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                        onPress={() => setShowPassword((v) => !v)}
                        style={[
                          styles.eyeBtn,
                          {
                            backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.08)",
                            borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.2)",
                          },
                        ]}
                      >
                        <Text style={[styles.eyeBtnText, { color: appTheme.colors.mintPale }]}>{showPassword ? "إخفاء" : "إظهار"}</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                )}

                {mode === "login" && (
                  <>
                    <Text style={[styles.formLead, { color: appTheme.colors.mint }]}>
                      سجّل الدخول باسم المستخدم أو البريد الإلكتروني أو رقم الهاتف.
                    </Text>

                    <Text style={[styles.fieldLabel, { color: accentText }]}>اسم المستخدم أو البريد أو الهاتف</Text>
                    <TextInput
                      accessibilityLabel="اسم المستخدم أو البريد أو الهاتف"
                      value={identifier}
                      onChangeText={setIdentifier}
                      autoCapitalize="none"
                      autoCorrect={false}
                      placeholder="username / name@example.com / +970..."
                      placeholderTextColor={appTheme.colors.mint}
                      style={[styles.inputLtr, inputThemeStyle, { color: appTheme.colors.cream }]}
                    />

                    <Text style={[styles.fieldLabel, { color: accentText }]}>كلمة المرور</Text>
                    <View style={styles.passwordWrap}>
                      <TextInput
                        accessibilityLabel="كلمة المرور"
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        maxLength={128}
                        placeholder="••••••••"
                        placeholderTextColor={appTheme.colors.mint}
                        style={[styles.inputLtr, styles.passwordInput, inputThemeStyle, { color: appTheme.colors.cream }]}
                      />
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                        onPress={() => setShowPassword((v) => !v)}
                        style={[
                          styles.eyeBtn,
                          {
                            backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.08)",
                            borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.2)",
                          },
                        ]}
                      >
                        <Text style={[styles.eyeBtnText, { color: appTheme.colors.mintPale }]}>{showPassword ? "إخفاء" : "إظهار"}</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                )}

                {mode === "change-password" && (
                  <>
                    <Text style={[styles.fieldLabel, { color: accentText }]}>كلمة المرور الحالية</Text>
                    <TextInput
                      accessibilityLabel="كلمة المرور الحالية"
                      value={currentPassword}
                      onChangeText={setCurrentPassword}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      placeholderTextColor={appTheme.colors.mint}
                      style={[styles.inputLtr, inputThemeStyle, { color: appTheme.colors.cream }]}
                    />
                    <Text style={[styles.fieldLabel, { color: accentText }]}>كلمة المرور الجديدة</Text>
                    <TextInput
                      accessibilityLabel="كلمة المرور الجديدة"
                      value={newPassword}
                      onChangeText={setNewPassword}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      placeholder="6 أحرف على الأقل"
                      placeholderTextColor={appTheme.colors.mint}
                      style={[styles.inputLtr, inputThemeStyle, { color: appTheme.colors.cream }]}
                    />
                    <Text style={[styles.fieldLabel, { color: accentText }]}>تأكيد كلمة المرور الجديدة</Text>
                    <TextInput
                      accessibilityLabel="تأكيد كلمة المرور الجديدة"
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      placeholderTextColor={appTheme.colors.mint}
                      style={[styles.inputLtr, inputThemeStyle, { color: appTheme.colors.cream }]}
                    />
                  </>
                )}

                {error && (
                  <View
                    style={[
                      styles.errorBox,
                      isTactile && { backgroundColor: "rgba(185,28,28,0.10)", borderColor: "rgba(185,28,28,0.45)" },
                    ]}
                  >
                    <Text style={[styles.errorText, { color: appTheme.colors.dangerSoft }]}>{error}</Text>
                  </View>
                )}

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={
                    mode === "register"
                      ? "تأكيد إنشاء الحساب"
                      : mode === "login"
                        ? "تأكيد تسجيل الدخول"
                        : "تحديث كلمة المرور"
                  }
                  accessibilityState={{ busy, disabled: busy }}
                  disabled={busy}
                  activeOpacity={0.85}
                  onPress={() => void handleSubmit()}
                  style={[
                    styles.submitButton,
                    { backgroundColor: appTheme.colors.gold },
                    isTactile && { borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: appTheme.style.cardBorderColor },
                    busy && styles.submitDisabled,
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator color={appTheme.colors.night} size="small" />
                  ) : (
                    <Text style={[styles.submitText, { color: appTheme.colors.night }]}>
                      {mode === "register"
                        ? "إنشاء الحساب الآن"
                        : mode === "login"
                          ? "تسجيل الدخول"
                          : "حفظ كلمة المرور"}
                    </Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: "flex-end", direction: "ltr" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(3,16,11,0.78)" },
  sheet: {
    maxHeight: "90%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 22,
    backgroundColor: APP_COLORS.ink,
    borderTopWidth: 1.5,
    borderColor: APP_COLORS.gold,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(227,179,65,0.55)",
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  pickerHeader: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sheetTitle: {
    color: APP_COLORS.cream,
    fontSize: 19,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255,248,231,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: { color: APP_COLORS.cream, fontSize: 22, lineHeight: 24, fontWeight: "700" },
  backChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(255,248,231,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.22)",
  },
  backChipText: { color: APP_COLORS.cream, fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  modeTabs: {
    flexDirection: arabicRow(),
    gap: 8,
    marginBottom: 12,
    padding: 4,
    borderRadius: 14,
    backgroundColor: "rgba(9,34,27,0.7)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.12)",
  },
  modeTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  modeTabActive: { backgroundColor: APP_COLORS.gold },
  modeTabText: { color: APP_COLORS.mintPale, fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  modeTabTextActive: { color: APP_COLORS.night, fontWeight: "900" },
  formContent: { paddingBottom: 12, gap: 6 },
  formLead: {
    color: APP_COLORS.mint,
    fontSize: 12,
    lineHeight: 18,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    marginBottom: 4,
  },
  fieldLabel: {
    color: APP_COLORS.goldPale,
    fontSize: 12,
    fontWeight: "800",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    marginTop: 6,
  },
  fieldHint: {
    color: APP_COLORS.mint,
    fontSize: 10.5,
    lineHeight: 16,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  inputRtl: {
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 12,
    color: APP_COLORS.cream,
    backgroundColor: "rgba(255,248,231,0.07)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.22)",
    textAlign: "right",
    writingDirection: "rtl",
    fontSize: 14,
  },
  inputLtr: {
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 12,
    color: APP_COLORS.cream,
    backgroundColor: "rgba(255,248,231,0.07)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.22)",
    textAlign: "left",
    writingDirection: "ltr",
    fontSize: 14,
  },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  countryPickerBtn: {
    minHeight: 46,
    paddingHorizontal: 10,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(227,179,65,0.14)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.45)",
  },
  countryPickerFlag: { fontSize: 17 },
  countryPickerCode: {
    color: APP_COLORS.goldPale,
    fontSize: 13.5,
    fontWeight: "900",
    writingDirection: "ltr",
  },
  countryPickerCaret: { color: APP_COLORS.goldPale, fontSize: 11 },
  phoneInput: { flex: 1 },
  passwordWrap: { flexDirection: "row", alignItems: "center", gap: 8 },
  passwordInput: { flex: 1 },
  eyeBtn: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,248,231,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  eyeBtnText: { color: APP_COLORS.mintPale, fontSize: 11.5, fontWeight: "800", writingDirection: "rtl" },
  countryList: { maxHeight: 320, marginTop: 10 },
  countryRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,248,231,0.08)",
  },
  countryRowActive: {
    backgroundColor: "rgba(227,179,65,0.16)",
    borderColor: APP_COLORS.gold,
    borderWidth: 1,
  },
  countryFlag: { fontSize: 20 },
  countryName: {
    flex: 1,
    color: APP_COLORS.cream,
    fontSize: 14,
    fontWeight: "800",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  countryDial: {
    color: APP_COLORS.goldPale,
    fontSize: 13.5,
    fontWeight: "900",
    writingDirection: "ltr",
  },
  emptyCountry: {
    color: APP_COLORS.mint,
    fontSize: 13,
    textAlign: "center",
    paddingVertical: 20,
    writingDirection: "rtl",
  },
  errorBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: "rgba(245,152,146,0.14)",
    borderWidth: 1,
    borderColor: "rgba(245,152,146,0.48)",
  },
  errorText: {
    color: APP_COLORS.dangerSoft,
    fontSize: 12,
    fontWeight: "800",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  submitButton: {
    minHeight: 48,
    marginTop: 12,
    borderRadius: 14,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  submitDisabled: { opacity: 0.6 },
  submitText: { color: APP_COLORS.night, fontSize: 15, fontWeight: "900", writingDirection: "rtl" },
});
