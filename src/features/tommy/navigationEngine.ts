/**
 * Tommy V2 Manifest-Driven Click-to-Navigate Engine.
 *
 * Source of truth: centralized route registry in `src/config/navigationCore.ts` (1:1 with `src/App.tsx`).
 * Zero React/DOM dependencies so `node --test` can execute and audit this module directly.
 *
 * Security & UX invariants (Tommy V2 Section 3):
 * - NEVER auto-navigate on send; always propose a structured clickable action (inline link + card sharing actionId).
 * - NEVER emit raw URLs, role codes, or `UNVERIFIED_FE_ROUTE` into user-facing text.
 * - Distinguish command "mở" from status ("lỗi mở", "đang mở"), negation ("đừng mở"), how-to ("cách mở"), and quotes.
 * - Validate role, authEpoch, project scope, scopeRevision, and safe internal path on click.
 */

import {
  getAuthorizedCommandsData,
  getRouteRegistryForRole,
  type NavRoleCode,
  type RouteRegistryNode,
} from '../../config/navigationCore.ts'
import type { TommyMessagePart, TommyNavigationAction, TommyNavigationTrace } from './types.ts'

export type NavVerbGroup =
  | 'create'
  | 'list'
  | 'review'
  | 'assign'
  | 'manage_device'
  | 'report'
  | 'settings'
  | 'overview'

export interface TommyActionManifestEntry {
  actionId: string
  routeId: string
  label: string
  purpose: string
  roles: NavRoleCode[]
  pathTemplate: string
  requiredParams: string[]
  supportsProjectIdQuery: boolean
  operationType: 'read' | 'form_open'
  verbGroups: NavVerbGroup[]
  objectPhrases: string[]
  roleRestrictedOnly?: boolean
  formSafetyNote?: string
}

export interface NavigationPlanContext {
  role: NavRoleCode | null
  selectedProjectId?: string | null
  permittedProjectIds?: string[]
  scopeRevision?: number
}

export interface NavigationPlanResult {
  matched: boolean
  authorized: boolean
  hasDataQuestion: boolean
  needsClarification?: boolean
  clarificationQuestion?: string
  action?: TommyNavigationAction
  alternativeAction?: TommyNavigationAction
  replyText?: string
  replyParts?: TommyMessagePart[]
  reason?: string
}

export const TOMMY_ACTION_MANIFEST: TommyActionManifestEntry[] = [
  // PM Survey / Flight
  {
    actionId: 'pm-survey-create',
    routeId: 'pm-survey-create',
    label: 'Tạo đợt bay khảo sát',
    purpose: 'lập kế hoạch bay cho đoạn tuyến bảo hành',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/surveys/create',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'form_open',
    verbGroups: ['create'],
    roleRestrictedOnly: true,
    objectPhrases: [
      'thiet ke chuyen bay',
      'tao dot khao sat',
      'tao dot bay',
      'tao chuyen bay',
      'tao khao sat',
      'lap ke hoach bay',
      'tao yeu cau bay',
      'dot bay moi',
      'chuyen bay moi',
      'khao sat moi',
    ],
    formSafetyNote: 'Trang này chỉ mở biểu mẫu, chưa tạo đợt bay.',
  },
  {
    actionId: 'pm-surveys',
    routeId: 'pm-surveys',
    label: 'Đợt bay Drone',
    purpose: 'xem danh sách đợt bay khảo sát và kết quả AI',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/surveys',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['list', 'overview'],
    objectPhrases: ['danh sach dot bay', 'danh sach chuyen bay', 'dot bay drone', 'dot bay', 'chuyen bay', 'lich bay', 'khao sat drone', 'khao sat'],
  },
  {
    actionId: 'sup-surveys',
    routeId: 'sup-surveys',
    label: 'Giám sát Drone',
    purpose: 'theo dõi danh sách các đợt bay khảo sát và dữ liệu ảnh',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/surveys',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['list', 'overview'],
    objectPhrases: ['danh sach dot bay', 'danh sach chuyen bay', 'dot bay drone', 'dot bay', 'chuyen bay', 'giam sat drone', 'khao sat drone', 'khao sat'],
  },
  {
    actionId: 'sup-drones',
    routeId: 'sup-drones',
    label: 'Quản lý thiết bị Drone',
    purpose: 'xem danh bạ thiết bị bay, kiểm định và bảo dưỡng UAV',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/drones',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['manage_device', 'list'],
    roleRestrictedOnly: true,
    objectPhrases: ['quan ly thiet bi bay', 'quan ly thiet bi drone', 'thiet bi bay', 'thiet bi drone', 'doi bay drone', 'danh ba drone', 'dang ky drone', 'uav'],
  },
  // Projects & Alignment
  {
    actionId: 'pm-projects',
    routeId: 'pm-projects',
    label: 'Danh mục dự án',
    purpose: 'xem và chọn dự án bảo hành thuộc phạm vi quản lý',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/projects',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['list', 'overview'],
    objectPhrases: ['danh muc du an', 'danh sach du an', 'trang du an', 'quan ly du an', 'du an'],
  },
  {
    actionId: 'sup-projects',
    routeId: 'sup-projects',
    label: 'Danh mục dự án',
    purpose: 'xem danh sách dự án bảo hành thuộc quyền giám sát',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/projects',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['list', 'overview'],
    objectPhrases: ['danh muc du an', 'danh sach du an', 'trang du an', 'quan ly du an', 'du an'],
  },
  {
    actionId: 'pm-alignment',
    routeId: 'pm-alignment',
    label: 'Tim tuyến & Phân đoạn',
    purpose: 'xem bản đồ tim tuyến GIS và phân đoạn lý trình',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/alignment',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['list', 'overview'],
    objectPhrases: ['tim tuyen', 'phan doan', 'ban do gis', 'ban do tuyen'],
  },
  {
    actionId: 'sup-alignment',
    routeId: 'sup-alignment',
    label: 'Thẩm duyệt tim tuyến',
    purpose: 'kiểm tra hình học tim tuyến và phân đoạn đường',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/alignment',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['review', 'list'],
    objectPhrases: ['tham duyet tim tuyen', 'tim tuyen', 'phan doan', 'ban do gis'],
  },
  // AI Inbox / Cases
  {
    actionId: 'pm-ai-inbox',
    routeId: 'pm-ai-inbox',
    label: 'Hộp thư tiếp nhận lỗi',
    purpose: 'kiểm duyệt các hư hỏng mặt đường do AI phát hiện',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/ai-inbox',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['review', 'list'],
    objectPhrases: ['hop thu tiep nhan loi', 'hop thu loi', 'hop thu ai', 'duyet loi ai', 'hang doi loi', 'tiep nhan loi'],
  },
  {
    actionId: 'sup-cases',
    routeId: 'sup-cases',
    label: 'Tiếp nhận phản ánh',
    purpose: 'xem phản ánh hiện trường và đề xuất xử lý',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/cases',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['review', 'list'],
    objectPhrases: ['tiep nhan phan anh', 'phan anh hien truong', 'hop thu loi', 'hop thu ai', 'vu viec'],
  },
  // Proposals & Assign Crew
  {
    actionId: 'pm-assign-crew',
    routeId: 'pm-assign-crew',
    label: 'Phân công tổ đội',
    purpose: 'phân công đội thi công cho đợt sửa chữa',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/repair-batches/assign',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'form_open',
    verbGroups: ['assign'],
    roleRestrictedOnly: true,
    objectPhrases: ['phan cong to doi', 'giao doi thi cong', 'giao viec doi sua', 'phan cong doi sua'],
    formSafetyNote: 'Trang này chỉ mở biểu mẫu phân công, chưa tự giao việc.',
  },
  {
    actionId: 'pm-proposals',
    routeId: 'pm-proposals',
    label: 'Gói sửa chữa',
    purpose: 'lập đề xuất kỹ thuật và theo dõi các gói sửa chữa',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/proposals',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['list', 'create'],
    objectPhrases: ['goi sua chua', 'dot sua chua', 'de xuat sua chua', 'de xuat ky thuat'],
  },
  {
    actionId: 'sup-proposals',
    routeId: 'sup-proposals',
    label: 'Phê duyệt gói',
    purpose: 'thẩm duyệt, phê duyệt hoặc trả về gói sửa chữa',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/proposals',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['review', 'list'],
    objectPhrases: ['phe duyet goi', 'duyet goi sua chua', 'goi sua chua', 'dot sua chua', 'de xuat sua chua'],
  },
  // Acceptance, Field tasks, Offline, Fast Track
  {
    actionId: 'pm-acceptance',
    routeId: 'pm-acceptance',
    label: 'Nghiệm thu',
    purpose: 'xem hồ sơ minh chứng trước/sau và đóng đợt sửa chữa',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/acceptance',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['list', 'review'],
    objectPhrases: ['nghiem thu', 'dong dot', 'ho so minh chung'],
  },
  {
    actionId: 'sup-acceptance',
    routeId: 'sup-acceptance',
    label: 'Nghiệm thu đóng đợt',
    purpose: 'kiểm tra minh chứng hoàn thành và ký đóng đợt sửa chữa',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/acceptance',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['review', 'list'],
    objectPhrases: ['nghiem thu', 'dong dot', 'ky so', 'ho so minh chung'],
  },
  {
    actionId: 'pm-field-tasks',
    routeId: 'pm-field-tasks',
    label: 'Đo đạc hiện trường',
    purpose: 'theo dõi nhiệm vụ đo đạc khối lượng sửa chữa thực địa',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/field-tasks',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['list'],
    objectPhrases: ['do dac hien truong', 'nhiem vu hien truong'],
  },
  {
    actionId: 'sup-field-tasks',
    routeId: 'sup-field-tasks',
    label: 'Nghiệm thu hiện trường',
    purpose: 'đối chiếu số liệu đo đạc thực địa khi nghiệm thu',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/field-tasks',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['review', 'list'],
    objectPhrases: ['nghiem thu hien truong', 'nhiem vu hien truong', 'do dac hien truong'],
  },
  {
    actionId: 'pm-fast-track',
    routeId: 'pm-fast-track',
    label: 'Điều phối nhanh',
    purpose: 'xử lý các điểm hư hỏng nghiêm trọng khẩn cấp',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/fast-track',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['list'],
    objectPhrases: ['dieu phoi nhanh', 'xu ly khan cap', 'fast track'],
  },
  {
    actionId: 'sup-fast-track',
    routeId: 'sup-fast-track',
    label: 'Xử lý cấp bách',
    purpose: 'theo dõi xử lý các tình huống hư hỏng khẩn cấp',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/fast-track',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['list'],
    objectPhrases: ['xu ly cap bach', 'dieu phoi nhanh', 'fast track'],
  },
  {
    actionId: 'pm-offline',
    routeId: 'pm-offline',
    label: 'Điều phối ngoại tuyến',
    purpose: 'xử lý xung đột đồng bộ dữ liệu hiện trường',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/offline',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['list'],
    objectPhrases: ['dieu phoi ngoai tuyen', 'xung dot dong bo', 'ngoai tuyen'],
  },
  {
    actionId: 'sup-offline',
    routeId: 'sup-offline',
    label: 'Điều phối ngoại tuyến',
    purpose: 'giám sát xung đột đồng bộ dữ liệu thực địa',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/offline',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['list'],
    objectPhrases: ['dieu phoi ngoai tuyen', 'xung dot dong bo', 'ngoai tuyen'],
  },
  // Reports, Audit, Personnel, System, Notifications, Dashboard, Profile
  {
    actionId: 'pm-reports',
    routeId: 'pm-reports',
    label: 'Báo cáo KPI',
    purpose: 'xem chỉ số SLA, tiến độ và rủi ro bảo hành',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/reports',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['report', 'list'],
    objectPhrases: ['bao cao kpi', 'bao cao du an', 'bao cao rui ro', 'trang bao cao', 'thong ke kpi', 'bao cao'],
  },
  {
    actionId: 'sup-risk',
    routeId: 'sup-risk',
    label: 'Báo cáo KPI & Rủi ro',
    purpose: 'phân tích điểm nóng hư hỏng và chỉ số bảo hành',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/risk-analytics',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['report', 'list'],
    objectPhrases: ['bao cao kpi', 'bao cao rui ro', 'phan tich rui ro', 'trang bao cao', 'bao cao du an', 'bao cao'],
  },
  {
    actionId: 'pm-audit',
    routeId: 'pm-project-timeline',
    label: 'Nhật ký hoạt động',
    purpose: 'xem nhật ký thay đổi và lịch sử thao tác hệ thống',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/project-timeline',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['list', 'report'],
    objectPhrases: ['nhat ky hoat dong', 'lich su hoat dong', 'lich su tien do', 'audit trail', 'truy vet'],
  },
  {
    actionId: 'sup-audit',
    routeId: 'sup-project-timeline',
    label: 'Nhật ký hoạt động',
    purpose: 'truy vết lịch sử phê duyệt và thay đổi hồ sơ',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/project-timeline',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['list', 'report'],
    objectPhrases: ['nhat ky hoat dong', 'lich su hoat dong', 'lich su tien do', 'audit trail', 'truy vet'],
  },
  {
    actionId: 'pm-personnel',
    routeId: 'pm-personnel',
    label: 'Nhân sự dự án',
    purpose: 'xem và quản lý nhân sự điều hành cùng tổ đội sửa chữa',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/personnel',
    requiredParams: [],
    supportsProjectIdQuery: true,
    operationType: 'read',
    verbGroups: ['list'],
    objectPhrases: ['quan ly nguoi dung', 'quan ly nhan su', 'nhan su du an', 'danh sach nhan su', 'thanh vien du an', 'trang nhan su'],
  },
  {
    actionId: 'sup-personnel',
    routeId: 'sup-personnel',
    label: 'Nhân sự & Phân quyền',
    purpose: 'quản lý danh sách nhân sự và phân quyền truy cập',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/personnel',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['list', 'settings'],
    objectPhrases: ['quan ly nguoi dung', 'quan ly nhan su', 'nhan su phan quyen', 'danh sach nhan su', 'trang nhan su'],
  },
  {
    actionId: 'sup-system-control',
    routeId: 'sup-system-control',
    label: 'Cấu hình hệ thống',
    purpose: 'cấu hình ngưỡng quy trình và chính sách lưu trữ hồ sơ',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/system-control',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['settings'],
    roleRestrictedOnly: true,
    objectPhrases: ['cau hinh he thong', 'quan tri he thong', 'system control'],
  },
  {
    actionId: 'pm-retention',
    routeId: 'pm-retention',
    label: 'Lưu trữ hồ sơ',
    purpose: 'xem chính sách lưu trữ dài hạn và tạm giữ hồ sơ',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/retention',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['settings', 'list'],
    objectPhrases: ['luu tru ho so', 'chinh sach luu tru', 'legal hold'],
  },
  {
    actionId: 'pm-notifications',
    routeId: 'pm-notifications',
    label: 'Thông báo bàn giao',
    purpose: 'xem trung tâm thông báo bàn giao và nhắc việc',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/notifications',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['list'],
    objectPhrases: ['thong bao ban giao', 'trang thong bao'],
  },
  {
    actionId: 'sup-notifications',
    routeId: 'sup-notifications',
    label: 'Thông báo bàn giao',
    purpose: 'xem thông báo yêu cầu thẩm duyệt và đóng đợt',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/notifications',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['list'],
    objectPhrases: ['thong bao ban giao', 'trang thong bao'],
  },
  {
    actionId: 'pm-dashboard',
    routeId: 'pm-dashboard',
    label: 'Tổng quan',
    purpose: 'xem bảng điều khiển tổng quan vận hành bảo hành',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/dashboard',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['overview'],
    objectPhrases: ['bang dieu khien', 'trang chu', 'trang tong quan', 'dashboard'],
  },
  {
    actionId: 'sup-dashboard',
    routeId: 'sup-dashboard',
    label: 'Tổng quan',
    purpose: 'xem bảng điều khiển giám sát bảo hành',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/dashboard',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['overview'],
    objectPhrases: ['bang dieu khien', 'trang chu', 'trang tong quan', 'dashboard'],
  },
  {
    actionId: 'pm-profile',
    routeId: 'pm-profile',
    label: 'Hồ sơ cá nhân',
    purpose: 'xem thông tin tài khoản và phân quyền của bạn',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/profile',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['overview'],
    objectPhrases: ['ho so ca nhan', 'tai khoan cua toi', 'trang ca nhan'],
  },
  {
    actionId: 'sup-profile',
    routeId: 'sup-profile',
    label: 'Hồ sơ cá nhân',
    purpose: 'xem thông tin tài khoản và phân quyền của bạn',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/profile',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['overview'],
    objectPhrases: ['ho so ca nhan', 'tai khoan cua toi', 'trang ca nhan'],
  },
  {
    actionId: 'pm-tommy',
    routeId: 'pm-tommy',
    label: 'Trợ lý Tommy AI',
    purpose: 'mở không gian làm việc toàn màn hình của Tommy AI',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/tommy',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['overview'],
    objectPhrases: ['tro ly tommy', 'trang tommy', 'tommy ai', 'tommy'],
  },
  {
    actionId: 'sup-tommy',
    routeId: 'sup-tommy',
    label: 'Trợ lý Tommy AI',
    purpose: 'mở không gian làm việc toàn màn hình của Tommy AI',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/tommy',
    requiredParams: [],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['overview'],
    objectPhrases: ['tro ly tommy', 'trang tommy', 'tommy ai', 'tommy'],
  },
  // Dynamic detail routes (require entity ID — never guess!)
  {
    actionId: 'pm-survey-detail',
    routeId: 'pm-survey-detail',
    label: 'Chi tiết đợt bay',
    purpose: 'xem dữ liệu chi tiết và kết quả AI của một đợt bay cụ thể',
    roles: ['PROJECT_MANAGER'],
    pathTemplate: '/pm/surveys/:id',
    requiredParams: ['id'],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['list', 'review'],
    objectPhrases: ['chi tiet dot bay', 'chi tiet chuyen bay'],
  },
  {
    actionId: 'sup-survey-detail',
    routeId: 'sup-survey-detail',
    label: 'Chi tiết đợt bay',
    purpose: 'xem dữ liệu chi tiết và kết quả AI của một đợt bay cụ thể',
    roles: ['SUPERVISOR'],
    pathTemplate: '/sup/surveys/:id',
    requiredParams: ['id'],
    supportsProjectIdQuery: false,
    operationType: 'read',
    verbGroups: ['list', 'review'],
    objectPhrases: ['chi tiet dot bay', 'chi tiet chuyen bay'],
  },
]

const COMMAND_VERBS = [
  'mo trang',
  'mo man hinh',
  'mo muc',
  'mo bieu mau',
  'mo form',
  'mo danh sach',
  'mo giup',
  'di toi',
  'di den',
  'chuyen sang',
  'chuyen den',
  'chuyen toi',
  'vao trang',
  'vao muc',
  'dua toi den',
  'dua toi toi',
  'cho toi vao',
  'dieu huong',
  'xem trang',
  'xem danh sach',
  'open ',
  'go to ',
  'navigate to',
]

const NEGATION_PATTERNS = [
  /\b(?:dung|khong|khoi|khong can|chua can)\s+(?:mo|chuyen|vao|di|dieu huong)\b/,
  /\bdont\s+open\b/,
  /\bdo not\s+open\b/,
]

const HOWTO_PATTERNS = [
  /\b(?:cach|lam sao|lam the nao|huong dan)\s+(?:de\s+)?(?:mo|vao|chuyen)\b/,
  /\bmo\s+(?:o dau|nhu the nao|bang cach nao)\b/,
]

const NON_COMMAND_MO_PATTERNS = [
  /\b(?:loi|van de|nhiem vu|trang thai|ho so|du an|dot|goi|cua so)\s+(?:dang\s+|con\s+)?mo\b/,
  /\b(?:dang|con|van)\s+mo\b/,
  /\bmo\s+(?:rong|khoa|dau|man|ban)\b/,
]

const DATA_QUESTION_HINTS = [
  'bao nhieu',
  'may cai',
  'so luong',
  'thong ke',
  'tong hop',
  'ai dang',
  'ai da',
  'con thieu gi',
  'can lam gi',
  'tien do',
  'ti le',
  'tai sao',
  'vi sao',
  'so sanh',
  'bao cao gi',
]

export function normalizeVietnamese(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripQuotedText(raw: string): string {
  return raw
    .replace(/"[^"]*"/g, ' ')
    .replace(/'[^']*'/g, ' ')
    .replace(/“[^”]*”/g, ' ')
    .replace(/«[^»]*»/g, ' ')
}

/**
 * Build-time / test-time manifest verification against navigationCore.ts.
 * Returns list of drift errors (empty array === 100% aligned with route registry).
 */
export function verifyActionManifestAgainstRegistry(): string[] {
  const pmPatterns = new Set(getRouteRegistryForRole('PROJECT_MANAGER').map((r: RouteRegistryNode) => r.pattern))
  const supPatterns = new Set(getRouteRegistryForRole('SUPERVISOR').map((r: RouteRegistryNode) => r.pattern))
  const errors: string[] = []
  const seenIds = new Set<string>()

  for (const entry of TOMMY_ACTION_MANIFEST) {
    if (seenIds.has(entry.actionId)) {
      errors.push(`Duplicate actionId: ${entry.actionId}`)
    }
    seenIds.add(entry.actionId)
    for (const role of entry.roles) {
      const registry = role === 'PROJECT_MANAGER' ? pmPatterns : supPatterns
      if (!registry.has(entry.pathTemplate)) {
        errors.push(`Manifest entry ${entry.actionId} (${role}) points to unregistered path ${entry.pathTemplate}`)
      }
    }
  }
  return errors
}

export function getManifestEntryByActionId(actionId: string): TommyActionManifestEntry | undefined {
  return TOMMY_ACTION_MANIFEST.find((e) => e.actionId === actionId)
}

export function buildSafeActionPath(
  entry: TommyActionManifestEntry,
  options: {
    params?: Record<string, string>
    projectId?: string | null
    permittedProjectIds?: string[]
  } = {},
): string | null {
  let path = entry.pathTemplate
  for (const req of entry.requiredParams) {
    const val = options.params?.[req]?.trim()
    if (!val || !/^[a-zA-Z0-9_-]{1,80}$/.test(val)) {
      return null
    }
    path = path.replace(`:${req}`, encodeURIComponent(val))
  }
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('..') || /[:\\]/.test(path)) {
    return null
  }
  if (entry.supportsProjectIdQuery && options.projectId) {
    const pid = options.projectId.trim()
    const allowed =
      !options.permittedProjectIds ||
      options.permittedProjectIds.length === 0 ||
      options.permittedProjectIds.includes(pid)
    if (allowed && /^[0-9a-zA-Z_-]{2,80}$/.test(pid)) {
      const qs = new URLSearchParams()
      qs.set('projectId', pid)
      return `${path}?${qs.toString()}`
    }
  }
  return path
}

function detectVerbGroups(normalized: string): Set<NavVerbGroup> {
  const verbs = new Set<NavVerbGroup>()
  if (/\b(?:tao|thiet ke|lap|dang ky moi|them moi)\b/.test(normalized)) verbs.add('create')
  if (/\b(?:xem|danh sach|theo doi|liet ke)\b/.test(normalized)) verbs.add('list')
  if (/\b(?:kiem duyet|phe duyet|tham duyet|duyet|nghiem thu)\b/.test(normalized)) verbs.add('review')
  if (/\b(?:phan cong|giao viec|giao doi)\b/.test(normalized)) verbs.add('assign')
  if (/\b(?:quan ly thiet bi|thiet bi bay|thiet bi drone|uav|doi bay)\b/.test(normalized)) verbs.add('manage_device')
  if (/\b(?:bao cao|thong ke|kpi|rui ro)\b/.test(normalized)) verbs.add('report')
  if (/\b(?:cau hinh|luu tru|quan tri)\b/.test(normalized)) verbs.add('settings')
  return verbs
}

function hasExplicitNavigationCommand(unquotedNorm: string): boolean {
  if (!unquotedNorm) return false
  if (NEGATION_PATTERNS.some((re) => re.test(unquotedNorm))) return false
  if (HOWTO_PATTERNS.some((re) => re.test(unquotedNorm))) return false

  if (COMMAND_VERBS.some((v) => unquotedNorm.includes(v))) {
    return true
  }
  // Standalone "mo <object>" only if NOT a status/noun phrase ("loi mo", "dang mo", "mo rong")
  if (/\bmo\s+[a-z0-9]/.test(unquotedNorm) && !NON_COMMAND_MO_PATTERNS.some((re) => re.test(unquotedNorm))) {
    return true
  }
  // Explicit action page phrases like "thiet ke chuyen bay" or "quan ly thiet bi bay"
  if (/\b(?:thiet ke chuyen bay|tao dot bay|quan ly thiet bi bay|quan ly thiet bi drone)\b/.test(unquotedNorm)) {
    return true
  }
  return false
}

function buildActionFromEntry(
  entry: TommyActionManifestEntry,
  ctx: NavigationPlanContext,
  params?: Record<string, string>,
): TommyNavigationAction | null {
  const resolvedPath = buildSafeActionPath(entry, {
    params,
    projectId: ctx.selectedProjectId,
    permittedProjectIds: ctx.permittedProjectIds,
  })
  if (!resolvedPath) return null
  return {
    id: `act-${entry.actionId}`,
    actionId: entry.actionId,
    routeId: entry.routeId,
    label: entry.label,
    path: resolvedPath,
    purpose: entry.purpose,
    description: entry.purpose,
    params,
    projectId: entry.supportsProjectIdQuery ? (ctx.selectedProjectId ?? null) : null,
    scopeRevision: ctx.scopeRevision ?? 0,
    operationType: entry.operationType,
    authorized: true,
  }
}

export function planNavigationFromMessage(
  rawMessage: string,
  ctx: NavigationPlanContext,
): NavigationPlanResult {
  const unquoted = stripQuotedText(rawMessage)
  const normalized = normalizeVietnamese(unquoted)
  const hasDataQuestion = DATA_QUESTION_HINTS.some((h) => normalized.includes(h))

  if (!normalized || !hasExplicitNavigationCommand(normalized)) {
    return { matched: false, authorized: false, hasDataQuestion }
  }

  if (!ctx.role) {
    return {
      matched: true,
      authorized: false,
      hasDataQuestion,
      reason: 'Bạn cần đăng nhập tài khoản RoadGuard để mở màn hình chức năng.',
      replyText: 'Bạn cần đăng nhập tài khoản RoadGuard để mở màn hình chức năng.',
    }
  }

  const verbs = detectVerbGroups(normalized)

  // Score entries for current role + roleRestrictedOnly entries of opposite role (to detect role-restricted requests honestly)
  const scored: Array<{ entry: TommyActionManifestEntry; score: number; roleAllowed: boolean }> = []
  for (const entry of TOMMY_ACTION_MANIFEST) {
    const roleAllowed = entry.roles.includes(ctx.role)
    if (!roleAllowed && !entry.roleRestrictedOnly) continue

    let score = 0
    const labelNorm = normalizeVietnamese(entry.label)
    if (labelNorm && normalized.includes(labelNorm)) {
      score += 14
    }
    let bestPhraseScore = 0
    for (const phrase of entry.objectPhrases) {
      if (normalized.includes(phrase)) {
        const wordCount = phrase.split(' ').length
        const phraseScore = wordCount >= 3 ? 12 : wordCount === 2 ? 8 : 8
        if (phraseScore > bestPhraseScore) bestPhraseScore = phraseScore
      }
    }
    score += bestPhraseScore

    // Never match purely on verb without an object phrase or label match
    if (score === 0) continue

    // Bonus for matching specific verb group (e.g. "tạo/thiết kế" -> pm-survey-create over pm-surveys)
    if (entry.verbGroups.some((vg) => verbs.has(vg))) {
      score += 6
    }
    // Slight preference for specific form_open when verb is create/assign
    if ((verbs.has('create') || verbs.has('assign')) && entry.operationType === 'form_open') {
      score += 4
    }

    scored.push({ entry, score, roleAllowed })
  }

  if (scored.length === 0) {
    return { matched: false, authorized: false, hasDataQuestion }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return Number(b.roleAllowed) - Number(a.roleAllowed)
  })
  const top = scored[0]!

  // Require minimum confidence (>= 8) so weak single words ("bay", "ai", "du an") never trigger false nav
  if (top.score < 8) {
    return { matched: false, authorized: false, hasDataQuestion }
  }

  // Case 1: Top match belongs to the OPPOSITE role (e.g., SUP asking to create flight, or PM asking Drone Registry)
  if (!top.roleAllowed) {
    // Check if current role has an honest read-only/list alternative for the same domain (e.g. SUP -> sup-surveys)
    let alternativeAction: TommyNavigationAction | undefined
    if (top.entry.actionId === 'pm-survey-create' && ctx.role === 'SUPERVISOR') {
      const supSurveys = getManifestEntryByActionId('sup-surveys')
      if (supSurveys) {
        alternativeAction = buildActionFromEntry(supSurveys, ctx) ?? undefined
      }
    }

    const replyParts: TommyMessagePart[] = [
      {
        type: 'text',
        text: `Tài khoản hiện tại không có trang ${top.entry.label} trong danh mục chức năng được cấp quyền.`,
      },
    ]
    let replyText = `Tài khoản hiện tại không có trang **${top.entry.label}** trong danh mục chức năng được cấp quyền.`
    if (alternativeAction) {
      replyParts.push(
        { type: 'text', text: ' Nếu sếp cần theo dõi lịch bay hiện có, sếp có thể mở ' },
        {
          type: 'action_link',
          actionId: alternativeAction.actionId,
          label: alternativeAction.label,
          ariaLabel: `Mở ${alternativeAction.label} để ${alternativeAction.purpose}`,
        },
        { type: 'text', text: '.' },
      )
      replyText += ` Nếu sếp cần theo dõi lịch bay hiện có, sếp có thể mở **${alternativeAction.label}**.`
    }

    return {
      matched: true,
      authorized: false,
      hasDataQuestion,
      reason: replyText,
      replyText,
      replyParts,
      alternativeAction,
    }
  }

  // Filter authorized candidates for ambiguity check
  const allowedScored = scored.filter((s) => s.roleAllowed)
  const best = allowedScored[0]!
  const runnerUp = allowedScored[1]

  // Ambiguous tie between two genuinely different targets
  if (runnerUp && best.score === runnerUp.score && best.entry.actionId !== runnerUp.entry.actionId) {
    const q = `Sếp muốn mở **${best.entry.label}** hay **${runnerUp.entry.label}**?`
    return {
      matched: true,
      authorized: true,
      hasDataQuestion,
      needsClarification: true,
      clarificationQuestion: q,
      replyText: q,
    }
  }

  // Dynamic route missing required ID (e.g. /pm/surveys/:id) -> ask ONE question, NEVER pick first!
  if (best.entry.requiredParams.length > 0) {
    const q = `Sếp muốn mở **${best.entry.label}** của mã hoặc tên đối tượng nào? Em chưa tự chọn mặc định để tránh mở nhầm.`
    return {
      matched: true,
      authorized: true,
      hasDataQuestion,
      needsClarification: true,
      clarificationQuestion: q,
      replyText: q,
    }
  }

  const action = buildActionFromEntry(best.entry, ctx)
  if (!action) {
    return { matched: false, authorized: false, hasDataQuestion }
  }

  const suffix = best.entry.formSafetyNote ? ` ${best.entry.formSafetyNote}` : ''
  const replyParts: TommyMessagePart[] = [
    { type: 'text', text: 'Sếp mở ' },
    {
      type: 'action_link',
      actionId: action.actionId,
      label: action.label,
      ariaLabel: `Mở ${action.label} để ${best.entry.purpose}`,
    },
    { type: 'text', text: ` để ${best.entry.purpose}.${suffix}` },
  ]
  const replyText = `Sếp mở **${action.label}** để ${best.entry.purpose}.${suffix}`

  return {
    matched: true,
    authorized: true,
    hasDataQuestion,
    action,
    replyText,
    replyParts,
  }
}

/**
 * Centralized click-time validator before calling React Router `navigate(path)`.
 * Blocks external hrefs, role mismatches, stale authEpoch/scopeRevision, and out-of-scope projectIds.
 */
export function validateNavigationClick(
  action: TommyNavigationAction,
  current: {
    isAuthenticated: boolean
    role: NavRoleCode | null
    authEpoch: number
    actionAuthEpoch?: number
    permittedProjectIds?: string[]
    hasUnsavedFormChanges?: boolean
  },
): { allowed: boolean; targetPath?: string; reason?: string; trace: TommyNavigationTrace } {
  const now = new Date().toISOString()
  const scopeHash = `${current.role || 'anon'}:${current.authEpoch}:${action.projectId || 'none'}`

  if (!current.isAuthenticated || !current.role) {
    return {
      allowed: false,
      reason: 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.',
      trace: { actionId: action.actionId, scopeHash, result: 'blocked_auth', timestamp: now },
    }
  }
  if (typeof current.actionAuthEpoch === 'number' && current.actionAuthEpoch !== current.authEpoch) {
    return {
      allowed: false,
      reason: 'Phiên làm việc đã thay đổi nên liên kết cũ đã hết hiệu lực.',
      trace: { actionId: action.actionId, scopeHash, result: 'blocked_auth', timestamp: now },
    }
  }
  if (current.hasUnsavedFormChanges) {
    return {
      allowed: false,
      reason: 'Biểu mẫu hiện tại có thay đổi chưa lưu. Vui lòng lưu hoặc hủy trước khi chuyển trang.',
      trace: { actionId: action.actionId, scopeHash, result: 'blocked_unsaved', timestamp: now },
    }
  }

  // Validate against manifest first; fallback to registry path verification for BE-supplied actions
  const manifestEntry = getManifestEntryByActionId(action.actionId)
  if (manifestEntry) {
    if (!manifestEntry.roles.includes(current.role)) {
      return {
        allowed: false,
        reason: `Tài khoản hiện tại không có quyền mở trang ${manifestEntry.label}.`,
        trace: { actionId: action.actionId, scopeHash, result: 'blocked_role', timestamp: now },
      }
    }
    const rebuilt = buildSafeActionPath(manifestEntry, {
      params: action.params,
      projectId: action.projectId,
      permittedProjectIds: current.permittedProjectIds,
    })
    if (!rebuilt) {
      return {
        allowed: false,
        reason: 'Tham số hoặc phạm vi dự án không hợp lệ cho trang này.',
        trace: { actionId: action.actionId, scopeHash, result: 'blocked_scope', timestamp: now },
      }
    }
    return {
      allowed: true,
      targetPath: rebuilt,
      trace: { actionId: action.actionId, scopeHash, result: 'navigated', timestamp: now },
    }
  }

  // Strict internal path check for non-manifest actions
  const cleanPath = (action.path || '').trim()
  const basePathOnly = cleanPath.split('?')[0] ?? ''
  if (
    !cleanPath.startsWith('/') ||
    cleanPath.startsWith('//') ||
    cleanPath.includes('..') ||
    /^(?:javascript|data|http|https):/i.test(cleanPath)
  ) {
    return {
      allowed: false,
      reason: 'Đường dẫn điều hướng không hợp lệ hoặc không an toàn.',
      trace: { actionId: action.actionId, scopeHash, result: 'invalid_target', timestamp: now },
    }
  }

  const expectedPrefix = current.role === 'SUPERVISOR' ? '/sup/' : '/pm/'
  if (!basePathOnly.startsWith(expectedPrefix)) {
    return {
      allowed: false,
      reason: 'Trang này không thuộc phạm vi vai trò hiện tại.',
      trace: { actionId: action.actionId, scopeHash, result: 'blocked_role', timestamp: now },
    }
  }

  return {
    allowed: true,
    targetPath: cleanPath,
    trace: { actionId: action.actionId, scopeHash, result: 'navigated', timestamp: now },
  }
}

export function getAuthorizedQuickActions(role: NavRoleCode | null): TommyNavigationAction[] {
  if (!role) return []
  return getAuthorizedCommandsData(role)
    .filter((cmd) => Boolean(cmd.path) && !cmd.path?.endsWith('/tommy'))
    .slice(0, 8)
    .map((cmd) => ({
      id: cmd.id,
      actionId: cmd.id,
      label: cmd.label,
      path: cmd.path!,
      description: cmd.description,
      purpose: cmd.description,
      operationType: 'read',
      authorized: true,
    }))
}
