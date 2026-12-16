import api from './axiosInstance'

const assistantService = {
  /**
   * GET /api/v1/assistant/status
   * Returns real-time backend, database, and AI provider status.
   */
  getStatus: () => api.get('/api/v1/assistant/status'),

  /**
   * POST /api/v1/assistant/chat
   * Sends a natural-language question with optional selected patient context.
   */
  sendMessage: (message, contextPatientId = null) =>
    api.post('/api/v1/assistant/chat', {
      message,
      context_patient_id: contextPatientId,
    }),
}

export default assistantService
