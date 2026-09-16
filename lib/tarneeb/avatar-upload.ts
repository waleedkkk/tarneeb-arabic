import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";

/**
 * اختيار صورة مخصصة للبروفايل/الشريك من معرض الجهاز.
 *
 * الثبات: روابط blob: على الويب تموت بتحديث الصفحة، فتُحوَّل هناك إلى
 * data: URL يُحفظ نصًا مع البيانات ويبقى بعد إعادة الفتح. على الهاتف
 * يُستخدم مسار الملف المباشر من المعرض.
 * ترجع null عند الإلغاء أو رفض الإذن أو أي فشل.
 */
const MAX_PERSISTED_DATA_URL = 3000000;

export async function pickCustomAvatar(): Promise<string | null> {
  try {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permission.status !== "granted") return null;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: "images",
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return null;
    const uri = result.assets[0].uri;
    if (Platform.OS === "web") {
      try {
        const response = await fetch(uri);
        const blob = await response.blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
          reader.onerror = () => reject(new Error("read"));
          reader.readAsDataURL(blob);
        });
        if (dataUrl.startsWith("data:image/") && dataUrl.length <= MAX_PERSISTED_DATA_URL) return dataUrl;
      } catch {
        // نسقط للرابط المباشر (يعمل للجلسة الحالية فقط)
      }
    }
    return uri;
  } catch {
    return null;
  }
}
