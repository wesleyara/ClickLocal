import { listDependencies } from '../../../../services/dependencies'
import { requireIdParam } from '../../../../utils/params'

export default defineEventHandler(event => listDependencies(requireIdParam(event)))
