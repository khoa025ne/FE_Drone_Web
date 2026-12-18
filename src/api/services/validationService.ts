import { apiClient } from '../client'
import {
  MeasurementValidationSample,
  MeasurementValidationRun
} from '../../types/domain'

export interface AsyncValidationJob {
  id: string
  code: string
  name: string
  progress: number
  status: 'RUNNING' | 'COMPLETED' | 'CANCELLED'
  section: string
  project_id: string
  estimated_seconds: number
}

export interface ValidationProjectOption {
  id: string
  name: string
  code: string
  chainage: string
  surface_type: string
}

export const VALIDATION_PROJECT_OPTIONS: ValidationProjectOption[] = []

export interface ExtendedValidationSample extends MeasurementValidationSample {
  project_id: string
}

export interface ExtendedValidationRun extends MeasurementValidationRun {
  project_id: string
}

// 100% DỮ LIỆU THẬT CSDL BACKEND DOCKER - KHÔNG DÙNG MOCK DATA

export const METRICS_FORMULA_EXPLANATION = {
  MAE: {
    name: 'Mean Absolute Error (Sai số tuyệt đối trung bình)',
    formula: 'MAE = (1/n) * Σ |y_ai - y_field|',
    description: 'Chỉ số đánh giá độ lệch trung bình giữa số đo AI và đo thực địa. Chuẩn TCVN 8819 yêu cầu MAE ≤ 2.0 mm.'
  },
  RMSE: {
    name: 'Root Mean Squared Error (Căn bậc hai sai số toàn phương)',
    formula: 'RMSE = sqrt((1/n) * Σ (y_ai - y_field)²)',
    description: 'Chỉ số phạt nặng các điểm sai số đột biến ngoại lai (outliers).'
  },
  BIAS: {
    name: 'Mean Signed Difference / Bias (Độ lệch hệ thống)',
    formula: 'Bias = (1/n) * Σ (y_ai - y_field)',
    description: 'Xác định xu hướng mô hình AI đang ước lượng non (Bias < 0) hay ước lượng già (Bias > 0).'
  },
  TCVN_COMPLIANCE: {
    name: 'Tỷ lệ mẫu đạt dung sai TCVN 8819 (≤ 2.0 mm)',
    formula: 'Compliance = (Số mẫu |error| ≤ 2.0mm / Tổng mẫu hợp lệ) * 100%',
    description: 'Ngưỡng nghiệm thu khoa học yêu cầu tối thiểu 85% mẫu hợp lệ nằm trong khoảng dung sai ±2.0 mm.'
  }
}

export const INITIAL_VALIDATION_METRICS = {
  total_samples: 0,
  included_samples: 0,
  excluded_samples: 0,
  mae_mm: 0,
  rmse_mm: 0,
  bias_mm: 0,
  tcvn_pass: true,
  tcvn_threshold_mm: 2.0,
  confidence_level_percent: 95,
  uncertainty_budget: {
    u_repeatability_mm: 0,
    u_instrument_mm: 0,
    u_camera_resolution_mm: 0,
    u_combined_expanded_mm: 0,
    coverage_factor_k: 2.0,
    confidence_p: 95
  },
  calibration_details: {
    calibrated_date: '',
    calibrated_by: '',
    instrument_serial: '',
    focal_length_equiv_mm: 0,
    gsd_ground_sampling_mm_per_pixel: 0,
    rtk_fix_rate_percent: 0
  }
}

export interface ValidationRunListItem {
  runId: string
  modelVersionId?: string | null
  datasetSplitId?: string | null
  status?: string | null
  measurementType?: string | null
  unit?: string | null
}

export interface ValidationPair {
  groundTruthId?: string | null
  derivedMeasurementId?: string | null
  sampleId?: string | null
  roadSectionVersionId?: string | null
  measurementType?: string | null
  unit?: string | null
  derivedUnit?: string | null
}

export interface ValidationListPage {
  runs: ValidationRunListItem[]
  pairs: ValidationPair[]
  nextRunOffset: number | null
  nextPairOffset: number | null
}

export interface ValidationResult {
  id: string
  usedCount?: number | null
  excludedCount?: number | null
  bias?: number | null
  mae?: number | null
  rmse?: number | null
  unit?: string | null
  exclusionReasons?: string[] | null
}

export const validationService = {
  /**
   * Lấy danh sách dự án trong phạm vi phụ trách của PM
   */
  getProjectOptions(): ValidationProjectOption[] {
    return VALIDATION_PROJECT_OPTIONS
  },

  async listValidationRuns(projectId: string, offsets: { runOffset: number; pairOffset: number }, signal?: AbortSignal): Promise<ValidationListPage> {
    const { data } = await apiClient.get<ValidationListPage>(`/projects/${projectId}/validation-runs`, {
      params: { ...offsets, limit: 25 }, signal,
    })
    const validNextOffset = (next: number | null, current: number) =>
      next === null || (Number.isInteger(next) && next > current)
    if (!Array.isArray(data?.runs) || !Array.isArray(data?.pairs) ||
      !data.runs.every(run => typeof run?.runId === 'string' && run.runId.length > 0) ||
      !data.pairs.every(pair => pair !== null && typeof pair === 'object') ||
      !validNextOffset(data.nextRunOffset, offsets.runOffset) ||
      !validNextOffset(data.nextPairOffset, offsets.pairOffset)) {
      throw new Error('Máy chủ trả dữ liệu đối soát hoặc offset không hợp lệ.')
    }
    return data
  },

  /**
   * Lấy danh sách các đợt chạy thử nghiệm AI (GET /api/v1/projects/{projectId}/ai-mock-runs)
   */
  async getAiMockRuns(projectId: string, signal?: AbortSignal): Promise<any[]> {
    if (!projectId || projectId === 'ALL') return []
    try {
      const res = await apiClient.get(`/projects/${projectId}/ai-mock-runs`, { signal })
      return res.data?.items || []
    } catch (err) {
      console.warn('Lỗi tải danh sách AI Mock Runs từ API:', err)
      return []
    }
  },

  /**
   * Khởi tạo đợt chạy thử nghiệm AI mới (POST /api/v1/projects/{projectId}/ai-mock-runs)
   */
  async createAiMockRun(projectId: string, request: any): Promise<any> {
    const key = crypto.randomUUID()
    const res = await apiClient.post(`/projects/${projectId}/ai-mock-runs`, request, {
      headers: { 'Idempotency-Key': key }
    })
    return res.data
  },

  /**
   * Đọc kết quả trích xuất khung hình của đợt chạy AI (GET /api/v1/projects/{projectId}/ai-mock-runs/{runId}/result)
   */
  async getAiMockRunResult(projectId: string, runId: string, signal?: AbortSignal): Promise<any> {
    const res = await apiClient.get(`/projects/${projectId}/ai-mock-runs/${runId}/result`, { signal })
    return res.data
  },

  /**
   * Tạo validation run chính thức (POST /api/v1/projects/{projectId}/validation-runs)
   */
  async createValidationRun(projectId: string, request: any): Promise<any> {
    const key = crypto.randomUUID()
    const res = await apiClient.post(`/projects/${projectId}/validation-runs`, request, {
      headers: { 'Idempotency-Key': key }
    })
    return res.data
  },

  /**
   * Đọc kết quả validation run (GET /api/v1/validation-runs/{runId})
   */
  async getValidationResult(runId: string, signal?: AbortSignal): Promise<ValidationResult> {
    const { data } = await apiClient.get<ValidationResult>(`/validation-runs/${runId}`, { signal })
    if (data?.id !== runId) throw new Error('Máy chủ trả sai đợt kiểm định.')
    return data
  }
}
