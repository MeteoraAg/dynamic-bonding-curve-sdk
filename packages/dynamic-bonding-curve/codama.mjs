import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
    extractPdasVisitor,
    rootNodeFromAnchorWithoutDefaultVisitor,
} from '@codama/nodes-from-anchor'
import { renderVisitor } from '@codama/renderers-js'
import {
    createFromRoot,
    deduplicateIdenticalDefinedTypesVisitor,
    getCommonInstructionAccountDefaultRules,
    setFixedAccountSizesVisitor,
    setInstructionAccountDefaultValuesVisitor,
    transformU8ArraysToBytesVisitor,
} from 'codama'

const root = dirname(fileURLToPath(import.meta.url))

function readIdl(name) {
    return JSON.parse(readFileSync(`${root}/src/idl/${name}/idl.json`, 'utf8'))
}

function definedTypeNames(node, names = new Set()) {
    if (Array.isArray(node)) {
        node.forEach((child) => definedTypeNames(child, names))
    } else if (node && typeof node === 'object') {
        if (node.defined) {
            names.add(node.defined.name ?? node.defined)
        }
        Object.values(node).forEach((child) => definedTypeNames(child, names))
    }
    return names
}

// The SDK calls one instruction of each of these programs, so their clients
// hold that instruction, the accounts named, and the types those reach.
function trimIdl(idl, { instructions, accounts }) {
    idl.instructions = idl.instructions.filter((instruction) =>
        instructions.includes(instruction.name)
    )
    idl.accounts = idl.accounts.filter((account) =>
        accounts.includes(account.name)
    )
    const kept = new Set(accounts)
    let pending = [...definedTypeNames(idl.instructions), ...accounts]
    while (pending.length > 0) {
        const types = idl.types.filter((type) => pending.includes(type.name))
        pending = [...definedTypeNames(types)].filter((name) => !kept.has(name))
        pending.forEach((name) => kept.add(name))
    }
    idl.types = idl.types.filter((type) => kept.has(type.name))
    idl.events = []
    idl.errors = []
    idl.constants = []
    return idl
}

async function render(idl, folder) {
    const codama = createFromRoot(rootNodeFromAnchorWithoutDefaultVisitor(idl))
    codama.update(extractPdasVisitor())
    codama.update(deduplicateIdenticalDefinedTypesVisitor())
    codama.update(setFixedAccountSizesVisitor())
    // Codama's common rules default `tokenProgram` to the SPL Token program.
    // Where the IDL names no address the program takes either token program,
    // so the builder takes it from the caller.
    const accountDefaultRules =
        getCommonInstructionAccountDefaultRules().filter(
            (rule) => !rule.account.test('tokenProgram')
        )
    codama.update(
        setInstructionAccountDefaultValuesVisitor(accountDefaultRules)
    )
    codama.update(transformU8ArraysToBytesVisitor())
    await codama.accept(
        renderVisitor(root, {
            generatedFolder: `src/generated/${folder}`,
            kitImportStrategy: 'rootOnly',
            syncPackageJson: false,
        })
    )
}

const dbc = readIdl('dynamic-bonding-curve')
const typeNamed = (name) => dbc.types.find((type) => type.name === name)

// `ConfigWithTransferHook` embeds the `PoolConfig` account. Codama renders an
// account's struct as the account only, so the embedded copy gets a type of
// its own, named after `PoolState`, the struct `TransferHookPool` embeds.
dbc.types.push({ ...typeNamed('PoolConfig'), name: 'PoolConfigState' })
typeNamed('ConfigWithTransferHook').type.fields.find(
    (field) => field.name === 'config'
).type.defined.name = 'PoolConfigState'

// `padding_0` and `_padding_0` of `MeteoraDammMigrationMetadata` would both
// render as `padding0`.
typeNamed('MeteoraDammMigrationMetadata').type.fields.find(
    (field) => field.name === '_padding_0'
).name = 'padding_1'

// Anchor writes `migration_metadata` as the mint seed of the LP token accounts
// of these instructions. The program takes the mint from that account's
// `lp_mint`, which each instruction also passes as `lp_mint`.
for (const name of [
    'migrate_meteora_damm_claim_lp_token',
    'migrate_meteora_damm_lock_lp_token',
]) {
    const instruction = dbc.instructions.find(
        (instruction) => instruction.name === name
    )
    for (const account of instruction.accounts) {
        for (const seed of account.pda?.seeds ?? []) {
            if (seed.kind === 'account' && seed.path === 'migration_metadata') {
                seed.path = 'lp_mint'
            }
        }
    }
}

await render(dbc, 'dynamic-bonding-curve')
await render(
    trimIdl(readIdl('dynamic-vault'), {
        instructions: ['initialize'],
        accounts: ['Vault'],
    }),
    'dynamic-vault'
)
await render(
    trimIdl(readIdl('damm-v1'), {
        instructions: ['create_lock_escrow'],
        accounts: [],
    }),
    'damm-v1'
)
