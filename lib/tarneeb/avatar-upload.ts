import * as ImagePicker from "expo-image-picker";

/**
 * اختيار صورة مخصصة للبروفايل/الشريك من معرض الجهاز.
 * ترجع رابط الصورة المختارة مباشرة (يُحفظ نصًا مع البيانات).
 * ترجع null عند الإلغاء أو رفض الإذن أو أي فشل.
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
    return result.assets[0].uri;
  } catch {
    return null;
  }
}
