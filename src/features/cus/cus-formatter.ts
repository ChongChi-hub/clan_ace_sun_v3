export type CusMode = 'SOLO' | 'DUO' | 'SQUAD';

export interface CusAnnouncementForm {
  title: string;
  eventDate: string;
  openTime: string;
  startTime: string;
  roomId: string;
  roomPassword: string;
  mapName: string;
  mode: CusMode;
  matchRule: string;
  banRule: string;
  penaltyText: string;
  prize1: string;
  prize2: string;
  prize3: string;
  prizeSpecial: string;
  enableBounty: boolean;
  bountyTarget: string;
  bountyReason: string;
  bountyContact: string;
  bountyRewardHint: string;
  rewardContact: string;
  includeRules: boolean;
  rulesText: string;
}

export const CUS_MAP_PRESETS = [
  'Miramar (M)',
  'Erangel (E)',
  'Sanhok (S)',
  'Vikendi (V)',
  'Rondo (R)',
  'Livik (L)',
  'Nusa (N)',
  'Karakin (K)',
] as const;

export const CUS_MATCH_RULE_PRESETS = [
  'BẮN TỰ DO',
  'CHỈ SÚNG LỤC / CHẢO',
  'SNIPER ONLY',
  'CẤM ĐỒ THÍNH',
] as const;

export const DEFAULT_CUS_RULES_TEXT = [
  '1. Các thành viên được Top phải chụp ảnh kết quả team mình để làm bằng chứng xác nhận nhận thưởng.',
  '2. Không gian lận, không sử dụng phần mềm thứ 3, hack hoặc toxic các người chơi khác.',
  '3. Chỉ những thành viên trong clan đã đổi tên có ký tự 『ACE』 mới được tham gia và nhận thưởng.',
  '4. Vào phòng Custom không tự ý nhảy ghế/đổi đội — vào vị trí nào giữ nguyên vị trí đó (vi phạm phạt 200.000đ/người).',
  '5. Đọc kỹ thể lệ và tham gia Custom đầy đủ hàng tuần (nếu bận vui lòng inbox báo trước cho QTV).',
  '6. Cận giờ Custom không vào trận rank để tránh trễ giờ cất cánh.',
  'Lưu ý: Thành viên vi phạm luật Custom sẽ không được nhận thưởng mà vẫn bị phạt 200.000đ/người (kể cả khi lọt Top). Các team lọt Top không chụp ảnh báo QTV sẽ không có bằng chứng xét thưởng.',
].join('\n');

export interface CusBuiltInTemplate {
  id: string;
  label: string;
  description: string;
  values: Partial<CusAnnouncementForm>;
}

export const CUS_BUILT_IN_TEMPLATES: readonly CusBuiltInTemplate[] = [
  {
    id: 'weekend',
    label: 'CUS cuối tuần',
    description: 'Mẫu chuẩn Custom giao lưu cuối tuần của 『ACE』 SUN.',
    values: {
      title: 'THÔNG BÁO CUSTOM GIAO LƯU CUỐI TUẦN',
      openTime: '20h45',
      startTime: '21h00',
      mapName: 'Miramar (M)',
      mode: 'DUO',
      matchRule: 'BẮN TỰ DO',
      banRule: 'Nhảy ghế linh tinh — vào ghế nào thì ở yên vị trí đó',
      penaltyText: '200.000đ / 1 lần vi phạm',
      prize1: '160',
      prize2: '120',
      prize3: '80',
      prizeSpecial: 'Tỷ Tỷ dẫn đi uống trà sữa!',
      enableBounty: true,
      bountyTarget: '『ACE』Chiếnn',
      bountyReason: 'mừng sinh nhật',
      bountyContact: '@Bình Bình',
      bountyRewardHint: 'Tiền mặt, Audi, xe máy, kim cương, hột xoàn... v.v.',
      rewardContact: '『ACE』Meoww ; 『ACE』TỷTỷ',
      includeRules: true,
      rulesText: DEFAULT_CUS_RULES_TEXT,
    },
  },
  {
    id: 'birthday',
    label: 'CUS sinh nhật',
    description: 'Bật sẵn tiết mục Treo đầu & chủ đề chúc mừng sinh nhật thành viên.',
    values: {
      title: '🎂 THÔNG BÁO CUSTOM MỪNG SINH NHẬT THÀNH VIÊN 『ACE』 SUN',
      openTime: '20h45',
      startTime: '21h00',
      mapName: 'Erangel (E)',
      mode: 'DUO',
      matchRule: 'BẮN TỰ DO',
      banRule: 'Nhảy ghế linh tinh — vào ghế nào thì ở yên vị trí đó',
      penaltyText: '200.000đ / 1 lần vi phạm',
      prize1: '160',
      prize2: '120',
      prize3: '80',
      prizeSpecial: 'Quà sinh nhật đặc biệt từ Clan & Tỷ Tỷ!',
      enableBounty: true,
      bountyTarget: '『ACE』Nhân Vật Chính',
      bountyReason: 'mừng sinh nhật tuổi mới thật rực rỡ',
      bountyContact: '@Bình Bình',
      bountyRewardHint: 'Tiền mặt, quà sinh nhật, thả tim, trà sữa full topping!',
      rewardContact: '『ACE』Meoww ; 『ACE』TỷTỷ',
      includeRules: true,
      rulesText: DEFAULT_CUS_RULES_TEXT,
    },
  },
  {
    id: 'friendly',
    label: 'CUS giao lưu clan bạn',
    description: 'Chế độ Squad giao lưu kết nối giữa 『ACE』 SUN và Clan bạn.',
    values: {
      title: '🤝 THÔNG BÁO CUSTOM GIAO LƯU CÙNG CLAN BẠN',
      openTime: '20h30',
      startTime: '20h45',
      mapName: 'Miramar (M)',
      mode: 'SQUAD',
      matchRule: 'BẮN TỰ DO',
      banRule: 'Nhảy ghế linh tinh, toxic hoặc phá luật giao lưu giữa 2 Clan',
      penaltyText: '200.000đ / 1 lần vi phạm',
      prize1: '200',
      prize2: '120',
      prize3: '80',
      prizeSpecial: 'Giao lưu kết nối — tôn trọng & fair-play giữa 2 Clan!',
      enableBounty: false,
      rewardContact: '『ACE』Meoww ; 『ACE』TỷTỷ',
      includeRules: true,
      rulesText: DEFAULT_CUS_RULES_TEXT,
    },
  },
  {
    id: 'recruitment',
    label: 'Thông báo tuyển thành viên',
    description: 'Mẫu chiêu mộ thành viên mới, test kỹ năng & giao lưu cùng Squad.',
    values: {
      title: '🔥 『ACE』 SUN CHIÊU MỘ THÀNH VIÊN MỚI',
      openTime: '20h30',
      startTime: '20h45',
      mapName: 'Erangel (E)',
      mode: 'SQUAD',
      matchRule: 'TEST KỸ NĂNG & GIAO LƯU CÙNG TEAM',
      banRule: 'Không sử dụng phần mềm thứ 3, không toxic, hoà đồng cùng anh em',
      penaltyText: '200.000đ / 1 lần vi phạm khi vào Clan',
      prize1: 'Slot chính thức 『ACE』 SUN',
      prize2: 'Hỗ trợ đổi tên ký tự 『ACE』',
      prize3: 'Tham gia Custom cuối tuần có thưởng',
      prizeSpecial: 'Hoà đồng — vui vẻ — gắn kết lâu dài!',
      enableBounty: false,
      rewardContact: '『ACE』Meoww ; 『ACE』TỷTỷ',
      includeRules: false,
      rulesText: DEFAULT_CUS_RULES_TEXT,
    },
  },
];

const VIETNAMESE_WEEKDAYS = [
  'Chủ nhật',
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
] as const;

const MODE_LABELS: Record<CusMode, { heading: string; teamNotice: string; splitNote: string }> = {
  SOLO: {
    heading: 'SOLO (Cá nhân)',
    teamNotice: 'Trách nhiệm cá nhân: Thành viên nào vi phạm thể lệ sẽ bị hủy kết quả và mất thưởng.',
    splitNote: '',
  },
  DUO: {
    heading: 'DUO (Team 2 người)',
    teamNotice:
      'Trách nhiệm tập thể: Vì bắn Duo, nếu 1 thành viên trong team vi phạm thể lệ (tự đổi chỗ, gian lận...), CẢ TEAM sẽ bị hủy kết quả và mất luôn tiền thưởng dù lọt Top!',
    splitNote: '(Lưu ý: Giải thưởng sẽ được chia đều theo đầu người cho 2 thành viên trong team Duo).',
  },
  SQUAD: {
    heading: 'SQUAD (Team 4 người)',
    teamNotice:
      'Trách nhiệm tập thể: Vì bắn Squad, nếu 1 thành viên trong team vi phạm thể lệ (tự đổi chỗ, gian lận...), CẢ TEAM sẽ bị hủy kết quả và mất luôn tiền thưởng dù lọt Top!',
    splitNote: '(Lưu ý: Giải thưởng sẽ được chia đều theo đầu người cho 4 thành viên trong team Squad).',
  },
};

function toIsoDateUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns the upcoming Sunday (or today if today is Sunday) in `YYYY-MM-DD`.
 */
export function getUpcomingSundayIso(refDate = new Date()): string {
  const utcDay = new Date(
    Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate())
  );
  const dayOfWeek = utcDay.getUTCDay(); // 0 = Sunday
  const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
  utcDay.setUTCDate(utcDay.getUTCDate() + daysUntilSunday);
  return toIsoDateUtc(utcDay);
}

/**
 * Formats `YYYY-MM-DD` into `Chủ nhật (Ngày 06/12)` safely without local-timezone drift.
 */
export function formatVietnameseWeekdayDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    return isoDate.trim() || 'Chủ nhật hàng tuần';
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(utcDate.getTime())) {
    return isoDate;
  }
  const weekday = VIETNAMESE_WEEKDAYS[utcDate.getUTCDay()] ?? 'Chủ nhật';
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return `${weekday} (Ngày ${dd}/${mm})`;
}

export function getDefaultCusForm(refDate = new Date()): CusAnnouncementForm {
  return {
    title: 'THÔNG BÁO CUSTOM GIAO LƯU CUỐI TUẦN',
    eventDate: getUpcomingSundayIso(refDate),
    openTime: '20h45',
    startTime: '21h00',
    roomId: '',
    roomPassword: '',
    mapName: 'Miramar (M)',
    mode: 'DUO',
    matchRule: 'BẮN TỰ DO',
    banRule: 'Nhảy ghế linh tinh — vào ghế nào thì ở yên vị trí đó',
    penaltyText: '200.000đ / 1 lần vi phạm',
    prize1: '160',
    prize2: '120',
    prize3: '80',
    prizeSpecial: 'Tỷ Tỷ dẫn đi uống trà sữa!',
    enableBounty: true,
    bountyTarget: '『ACE』Chiếnn',
    bountyReason: 'mừng sinh nhật',
    bountyContact: '@Bình Bình',
    bountyRewardHint: 'Tiền mặt, Audi, xe máy, kim cương, hột xoàn... v.v.',
    rewardContact: '『ACE』Meoww ; 『ACE』TỷTỷ',
    includeRules: true,
    rulesText: DEFAULT_CUS_RULES_TEXT,
  };
}

/**
 * Builds the formatted CLAN ACE SUN Custom announcement ready to copy into Messenger/Zalo.
 */
export function buildCusAnnouncementText(form: CusAnnouncementForm): string {
  const dateLabel = formatVietnameseWeekdayDate(form.eventDate);
  const modeInfo = MODE_LABELS[form.mode];
  const openTime = form.openTime.trim() || '20h45';
  const startTime = form.startTime.trim() || '21h00';
  const mapName = form.mapName.trim() || 'Miramar (M)';
  const matchRule = form.matchRule.trim() || 'BẮN TỰ DO';
  const roomId = form.roomId.trim();
  const roomPassword = form.roomPassword.trim();

  const roomAccessLine = roomId
    ? `${openTime}: Mở phòng — ID Phòng: ${roomId}${roomPassword ? ` | Mật khẩu: ${roomPassword}` : ''}`
    : `${openTime}: Mở phòng, tất cả Thành viên 『ACE』 SUN vô Box Thông Báo lấy ID nhé.`;

  const lines: string[] = [
    form.title.trim() || 'THÔNG BÁO CUSTOM GIAO LƯU CUỐI TUẦN',
    '',
    `Vào tối ${dateLabel}, Clan 『ACE』 SUN sẽ tổ chức trận Custom giao lưu cuối tuần — anh em lên đồ xõa hết mình nào!`,
    '',
    'THỜI GIAN:',
    `- ${roomAccessLine}`,
    `- ${startTime}: Chốt sổ, máy bay cất cánh! ✈`,
    '',
    `MAP: ${mapName} | CHẾ ĐỘ: ${modeInfo.heading}`,
    `THỂ LỆ TRẬN NÀY: ${matchRule}`,
    '',
    'LUẬT NGHIÊM CẤM:',
    `- CẤM: ${form.banRule.trim() || 'Nhảy ghế linh tinh — vào ghế nào thì ở yên vị trí đó'}`,
    `=> HÌNH PHẠT: Ai vi phạm luật sẽ bị phạt ${form.penaltyText.trim() || '200.000đ / 1 lần vi phạm'}. (Các QTV nhớ nhắc nhở và phổ biến kỹ cho TVM để tránh sai phạm mất tiền oan).`,
    '',
    'CƠ CẤU GIẢI THƯỞNG:',
    `🥇 Giải Nhất: ${form.prize1.trim() || '160'}`,
    `🥈 Giải Nhì: ${form.prize2.trim() || '120'}`,
    `🥉 Giải Ba: ${form.prize3.trim() || '80'}`,
  ];

  if (form.prizeSpecial.trim()) {
    lines.push(`🎁 Giải Đặc Biệt: ${form.prizeSpecial.trim()}`);
  }
  if (modeInfo.splitNote) {
    lines.push(modeInfo.splitNote);
  }

  if (form.enableBounty) {
    const target = form.bountyTarget.trim() || 'Thành viên tiêu điểm';
    const reason = form.bountyReason.trim() ? ` để ${form.bountyReason.trim()}` : '';
    const contact = form.bountyContact.trim() || '@Bình Bình';
    const reward = form.bountyRewardHint.trim() || 'Tiền mặt & quà tặng hấp dẫn';
    lines.push(
      '',
      'TIẾT MỤC "TREO ĐẦU" (Rất khuyến khích):',
      `Ghét đứa nào lụm đứa đó! Đặc biệt khuyến khích anh em treo đầu nhân vật chính ${target}${reason}. Inbox ngay cho ${contact} để treo đầu! Định giá 1 cái đầu bao gồm: ${reward}`
    );
  }

  lines.push(
    '',
    '⚠ NHỮNG LƯU Ý QUAN TRỌNG TỪ BAN TỔ CHỨC:',
    '- Quy tắc chia team: Chủ phòng sẽ là người trực tiếp gửi lời mời. Các thành viên vào phòng phải Ở NGUYÊN VỊ TRÍ, tuyệt đối không tự ý nhảy/chọn team.',
    '- Ký tự Clan: CHỈ những thành viên đã đổi tên có Ký tự Clan 『ACE』 trong game mới được tham gia và nhận giải.',
    `- ${modeInfo.teamNotice}`,
    '- Tự giác: Vui lòng đọc kỹ thể lệ, nếu ai lỡ tay sai phạm thì tự động đóng phạt nhé.',
    '',
    `Chúc toàn thể anh em 『ACE』 SUN có một buổi tối Custom bùng nổ! Đừng quên ${openTime} có mặt lấy ID!`
  );

  if (form.includeRules) {
    lines.push(
      '',
      '------------------------',
      'QUY ĐỊNH THAM GIA CUS:',
      form.rulesText.trim() || DEFAULT_CUS_RULES_TEXT
    );
  }

  if (form.rewardContact.trim()) {
    lines.push('', `LH QTV nhận thưởng & xác nhận Top: ${form.rewardContact.trim()}`);
  }

  lines.push('', 'CHÚC ANH CHỊ EM THAM GIA CUS VUI VẺ!');

  return lines.join('\n');
}
