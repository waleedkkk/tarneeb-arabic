/** نصوص شرح تفاعل الشريك مع إشارات اللاعب */
export const PARTNER_SIGNAL_DIALOGUES = [
  "فهمت عليك، تاركها إلك 🤝",
  "وصلت الإشارة، اتركها علي 🎯",
  "رجعتلك نوعك مثل ما بدك 😉",
  "قريت حركتك صح 👏",
];

export function getPartnerSignalComment(): string {
  const index = Math.floor(Math.random() * PARTNER_SIGNAL_DIALOGUES.length);
  return PARTNER_SIGNAL_DIALOGUES[index];
}
