import { space } from './index.js'
export const imessage = () => ({ space: { create: async p => space('any;-;' + p), get: async id => space(id) } })
imessage.config = () => ({})
