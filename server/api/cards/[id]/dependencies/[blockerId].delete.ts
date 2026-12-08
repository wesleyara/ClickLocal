import { removeDependency } from '../../../../services/dependencies'
import { requireIdParam } from '../../../../utils/params'

export default defineEventHandler(event => removeDependency(requireIdParam(event), requireIdParam(event, 'blockerId')))
