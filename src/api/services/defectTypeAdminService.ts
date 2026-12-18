import { apiClient } from '../client'

/** Danh mục loại hư hỏng cố định (BE contract 12–19/12/2026: chỉ đọc GET /catalog/defect-types/admin cho Giám sát; POST/PUT trả 403 access_forbidden). */
export interface DefectTypeAdmin { code: string; name: string; description?: string | null; isActive: boolean; version: string }
export interface DefectTypeInput { name: string; description?: string; isActive: boolean; reason: string }
export const CODE_RULE = /^[A-Z0-9_-]{1,80}$/

const FIXED_CATALOG_ERROR = 'Danh mục loại hư hỏng hiện là danh mục cố định từ hệ thống (chỉ đọc).'

export const defectTypeAdminService = {
  async list(): Promise<DefectTypeAdmin[]> {
    const { data } = await apiClient.get<DefectTypeAdmin[]>('/catalog/defect-types/admin')
    if (!Array.isArray(data) || data.some((d) => !d.code || typeof d.isActive !== 'boolean' || !d.version)) {
      throw new Error('Danh mục loại hư hỏng trả sai contract.')
    }
    return data
  },
  async create(_code: string, _input: DefectTypeInput): Promise<never> {
    throw new Error(FIXED_CATALOG_ERROR)
  },
  async update(_row: DefectTypeAdmin, _input: DefectTypeInput): Promise<never> {
    throw new Error(FIXED_CATALOG_ERROR)
  },
}
