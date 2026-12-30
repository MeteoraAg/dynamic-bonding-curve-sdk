import type { DbcRpc } from './helpers/chain'
import {
    CreatorService,
    MigrationService,
    PartnerService,
    PoolService,
    StateService,
} from './services'

export interface DbcProvider {
    readonly rpc: DbcRpc
}

export interface DbcClientContext extends DbcProvider {
    readonly state: StateService
}

/** One RPC shared by the pool, partner, creator, migration and state services. */
export class DynamicBondingCurveClient implements DbcClientContext {
    readonly rpc: DbcRpc
    readonly pool: PoolService
    readonly partner: PartnerService
    readonly creator: CreatorService
    readonly migration: MigrationService
    readonly state: StateService

    constructor(rpc: DbcRpc) {
        this.rpc = rpc
        this.state = new StateService(this)
        this.pool = new PoolService(this)
        this.partner = new PartnerService(this)
        this.creator = new CreatorService(this)
        this.migration = new MigrationService(this)
    }
}
