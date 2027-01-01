import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
    extractPdasVisitor,
    rootNodeFromAnchorWithoutDefaultVisitor,
} from '@codama/nodes-from-anchor'
import { getRenderMapVisitor } from '@codama/renderers-go'
import {
    createFromRoot,
    deduplicateIdenticalDefinedTypesVisitor,
    updateProgramsVisitor,
} from 'codama'

const root = dirname(fileURLToPath(import.meta.url))
const idl = JSON.parse(
    readFileSync(`${root}/../src/idl/dynamic-bonding-curve/idl.json`, 'utf8')
)

// The SDK is for users of the program. Instructions that only an admin or an
// operator can send are left out, with their events.
const operatorInstructions = new Set([
    'claim_protocol_fee2',
    'claim_protocol_pool_creation_fee',
    'close_claim_protocol_fee_operator',
    'close_operator_account',
    'close_token_badge',
    'create_operator_account',
    'create_token_badge',
])
const operatorEvents = new Set([
    'EvtClaimPoolCreationFee',
    'EvtClaimProtocolFee2',
    'EvtCloseClaimFeeOperator',
    'EvtCloseTokenBadge',
    'EvtCreateClaimFeeOperator',
    'EvtCreateTokenBadge',
])
const operatorAccounts = new Set(['ClaimFeeOperator', 'Operator'])

function without(nodes, names) {
    const kept = nodes.filter(({ name }) => !names.has(name))
    if (nodes.length - kept.length !== names.size) {
        throw new Error(`The IDL misses one of ${[...names].join(', ')}`)
    }
    return kept
}
idl.instructions = without(idl.instructions, operatorInstructions)
idl.events = without(idl.events, operatorEvents)
idl.accounts = without(idl.accounts, operatorAccounts)

const types = new Map(idl.types.map((type) => [type.name, type]))

// `ConfigWithTransferHook` embeds the `PoolConfig` account. Codama renders an
// account's struct as the account only, so the embedded copy gets a type of
// its own, named after `PoolState`, the struct `TransferHookPool` embeds.
types.set('PoolConfigState', {
    ...types.get('PoolConfig'),
    name: 'PoolConfigState',
})
types
    .get('ConfigWithTransferHook')
    .type.fields.find(({ name }) => name === 'config').type.defined.name =
    'PoolConfigState'

// `padding_0` and `_padding_0` would both render as `Padding0`.
types
    .get('MeteoraDammMigrationMetadata')
    .type.fields.find(({ name }) => name === '_padding_0').name = 'padding_1'

// Anchor writes `migration_metadata` as the mint seed of the LP token accounts
// of these instructions. The program takes the mint from that account's
// `lp_mint`, which each instruction also passes as `lp_mint`.
for (const name of [
    'migrate_meteora_damm_claim_lp_token',
    'migrate_meteora_damm_lock_lp_token',
]) {
    const { accounts } = idl.instructions.find(
        (instruction) => instruction.name === name
    )
    for (const seed of accounts.flatMap(({ pda }) => pda?.seeds ?? [])) {
        if (seed.path === 'migration_metadata') seed.path = 'lp_mint'
    }
}

const used = new Set()
function use(node) {
    if (node === null || typeof node !== 'object') return
    const name = node.defined?.name
    if (name && !used.has(name)) {
        used.add(name)
        use(types.get(name))
    }
    Object.values(node).forEach(use)
}
use(idl.instructions)
for (const { name } of [...idl.accounts, ...idl.events]) {
    use({ defined: { name } })
}
idl.types = [...types.values()].filter(({ name }) => used.has(name))

// The renderer has no events. An event is encoded like an account, a
// discriminator and the fields, so it is rendered as one.
idl.accounts.push(...idl.events)
idl.events = []

const codama = createFromRoot(rootNodeFromAnchorWithoutDefaultVisitor(idl))
codama.update(extractPdasVisitor())
codama.update(deduplicateIdenticalDefinedTypesVisitor())
codama.update(
    updateProgramsVisitor({
        dynamicBondingCurve: { name: 'dynamicbondingcurve' },
    })
)

const output = `${root}/dynamicbondingcurve`
rmSync(output, { recursive: true, force: true })
mkdirSync(output)
let optionalFields = 0
for (const [path, { content }] of codama.accept(getRenderMapVisitor())) {
    writeFileSync(
        `${output}/${path.replace('account_evt_', 'event_')}`,
        content
            .replace(/^(\/\/ (Evt\w+) is the `\2`) account\.$/m, '$1 event.')
            // Without the tag the encoder leaves out the byte that says whether
            // the option has a value.
            .replace(/^\s+\w+\s+\*\w+(\.\w+)?$/gm, (field) => {
                optionalFields++
                return `${field} \`bin:"optional"\``
            })
    )
}
const wantOptionalFields = idl.types
    .flatMap(({ type }) => type.fields ?? [])
    .filter(({ type }) => type?.option).length
if (optionalFields !== wantOptionalFields) {
    throw new Error(
        `Tagged ${optionalFields} optional fields, the IDL has ${wantOptionalFields}`
    )
}

const gofmt = spawnSync('gofmt', ['-w', output], { encoding: 'utf8' })
if (gofmt.status !== 0) {
    throw gofmt.error ?? new Error(gofmt.stderr)
}
