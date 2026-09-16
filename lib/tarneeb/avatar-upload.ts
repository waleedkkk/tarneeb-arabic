import { copyAsync, documentDirectory } from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";

/**
 * اختيار صورة مخصصة للبروفايل/الشريك من معرض الجهاز.
 * تُنسخ لملف دائم بمجلد المستندات (روابط الكاش تُمسح من النظام)،
 * وعلى الويب يُستخدم الرابط المباشر. ترجع null عند الإلغاء أو رفض الإذن.
 */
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
    if (uri.startsWith("file://") && documentDirectory) {
      const destination = `${documentDirectory}avatar-${Date.now()}.jpg`;
      await copyAsync({ from: uri, to: destination });
      return destination;
    }
    return uri;
  } catch {
    return null;
  }
}
