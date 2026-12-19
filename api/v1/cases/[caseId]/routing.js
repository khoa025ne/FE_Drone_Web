import { isValidUuid, proxyStrongEtagGet } from '../../../_lib/strongEtagProxy.js'

export default async function handler(req, res) {
  const caseId = Array.isArray(req.query?.caseId) ? req.query.caseId[0] : req.query?.caseId
  if (!isValidUuid(caseId)) {
    res.statusCode = 400
    res.setHeader('Cache-Control', 'private, no-store, no-transform')
    res.end('Invalid caseId')
    return
  }
  await proxyStrongEtagGet(req, res, `/api/v1/cases/${caseId}/routing`)
}
