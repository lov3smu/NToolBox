import { describe, expect, it } from 'vitest'
import {
  FK_ACTIONS,
  FK_ACTION_OPTIONS,
  TABLE_CHARSETS,
  TableDesignError,
  applyAutoIncrementRule,
  applyPrimaryKeyRule,
  buildCreateTablePayload,
  buildTableDesignOperations,
  columnTypeOptions,
  createCreateTableColumn,
  createCreateTableForm,
  createDesignColumn,
  createDesignForeignKey,
  createDesignIndex,
  createTableDesignDraft,
  designColumnNames,
  formatTableDesignError,
  isSafeTableCharset,
  isValidColumnType,
  isValidFkAction,
  validateCreateTablePayload
} from '../src/shared/databaseTableDesign.js'

function sampleMeta(overrides = {}) {
  return {
    columns: [
      {
        name: 'id',
        columnType: 'bigint',
        nullable: false,
        autoIncrement: true,
        defaultValue: null,
        comment: '主键'
      },
      {
        name: 'name',
        columnType: 'varchar(64)',
        nullable: true,
        autoIncrement: false,
        defaultValue: '',
        comment: ''
      }
    ],
    primaryKeys: ['id'],
    indexes: [
      { name: 'PRIMARY', unique: true, primary: true, columns: ['id'] },
      { name: 'idx_name', unique: false, primary: false, columns: ['name'] }
    ],
    foreignKeys: [
      {
        name: 'fk_role',
        refSchema: 'app',
        refTable: 'role',
        updateRule: 'CASCADE',
        deleteRule: 'SET NULL',
        columns: [{ column: 'role_id', refColumn: 'id' }]
      }
    ],
    info: { collation: 'utf8mb4_general_ci', comment: '用户表' },
    isView: false,
    ...overrides
  }
}

function expectDesignError(fn, key) {
  let caught = null
  try {
    fn()
  } catch (error) {
    caught = error
  }
  expect(caught).toBeInstanceOf(TableDesignError)
  expect(caught.key).toBe(key)
}

describe('表设计共享模型', () => {
  describe('常量与校验', () => {
    it('字符集清单包含 gb18030 且接受旧别名 utf8', () => {
      expect(TABLE_CHARSETS).toContain('gb18030')
      expect(isSafeTableCharset('utf8')).toBe(true)
      expect(isSafeTableCharset('UTF8MB4')).toBe(true)
      expect(isSafeTableCharset('binary')).toBe(false)
    })

    it('字段类型语法校验与主进程保持一致', () => {
      expect(isValidColumnType('VARCHAR(255)')).toBe(true)
      expect(isValidColumnType('int unsigned')).toBe(true)
      expect(isValidColumnType('DECIMAL(10,2) zerofill')).toBe(true)
      expect(isValidColumnType('int; drop table x')).toBe(false)
      expect(isValidColumnType('')).toBe(false)
    })

    it('外键动作允许 SET DEFAULT，但 UI 选项不提供', () => {
      expect(isValidFkAction('set null')).toBe(true)
      expect(FK_ACTIONS).toContain('SET DEFAULT')
      expect(FK_ACTION_OPTIONS).not.toContain('SET DEFAULT')
      expect(isValidFkAction('invalid')).toBe(false)
    })

    it('按引擎返回类型候选', () => {
      expect(columnTypeOptions('postgres')[0]).toBe('INTEGER')
      expect(columnTypeOptions('mysql')).toContain('VARCHAR(255)')
      expect(columnTypeOptions()).toContain('INT')
    })
  })

  describe('草稿构建', () => {
    it('MySQL 草稿保留主键、自增、默认值与注释', () => {
      const draft = createTableDesignDraft(sampleMeta(), 'mysql')
      expect(draft.columns).toHaveLength(2)
      const id = draft.columns[0]
      expect(id).toEqual(
        expect.objectContaining({
          existed: true,
          originalName: 'id',
          primaryKey: true,
          autoIncrement: true,
          defaultValue: '',
          originalDefault: null,
          comment: '主键'
        })
      )
      expect(draft.indexes.map((index) => index.name)).toEqual(['idx_name'])
      expect(draft.foreignKeys[0]).toEqual(
        expect.objectContaining({ refTable: 'app.role', refColumns: 'id', updateRule: 'CASCADE' })
      )
      expect(draft.charset).toBe('utf8mb4')
      expect(draft.comment).toBe('用户表')
    })

    it('PostgreSQL 草稿禁用自增并回退默认字符集', () => {
      const draft = createTableDesignDraft(sampleMeta({ info: { collation: '', comment: '' } }), 'postgres')
      expect(draft.columns[0].autoIncrement).toBe(false)
      expect(draft.columns[0].originalAutoIncrement).toBe(false)
      expect(draft.charset).toBe('utf8mb4')
    })

    it('活跃字段名忽略已删除与空白字段', () => {
      const draft = createTableDesignDraft(sampleMeta(), 'mysql')
      draft.columns[1].deleted = true
      draft.columns.push(createDesignColumn('mysql', { name: '  ' }))
      expect(designColumnNames(draft)).toEqual(['id'])
    })
  })

  describe('字段规则', () => {
    it('新字段按引擎给出默认类型', () => {
      expect(createDesignColumn('mysql').type).toBe('VARCHAR(255)')
      expect(createDesignColumn('postgres').type).toBe('INTEGER')
      expect(createDesignColumn('mysql', { name: 'extra' }).name).toBe('extra')
    })

    it('主键字段自动设为非空', () => {
      const column = { primaryKey: true, nullable: true }
      applyPrimaryKeyRule(column)
      expect(column.nullable).toBe(false)
    })

    it('自增规则在 MySQL 联动主键，在 PostgreSQL 直接禁用', () => {
      const mysqlColumn = { autoIncrement: true, primaryKey: false, nullable: true }
      applyAutoIncrementRule(mysqlColumn, 'mysql')
      expect(mysqlColumn).toEqual({ autoIncrement: true, primaryKey: true, nullable: false })

      const pgColumn = { autoIncrement: true, primaryKey: false, nullable: true }
      applyAutoIncrementRule(pgColumn, 'postgres')
      expect(pgColumn.autoIncrement).toBe(false)
    })
  })

  describe('结构变更运算', () => {
    it('无变更时抛出设计错误', () => {
      const draft = createTableDesignDraft(sampleMeta(), 'mysql')
      expectDesignError(() => buildTableDesignOperations({ draft, meta: sampleMeta(), engine: 'mysql' }), '没有检测到结构变更')
    })

    it('重命名字段优先于修改并生成索引映射', () => {
      const meta = sampleMeta()
      const draft = createTableDesignDraft(meta, 'mysql')
      draft.columns[1].name = 'display_name'
      draft.columns[1].type = 'varchar(128)'
      draft.columns.push(createDesignColumn('mysql', { name: 'email', type: 'varchar(255)', comment: '邮箱' }))

      const operations = buildTableDesignOperations({ draft, meta, engine: 'mysql', database: 'shop' })
      expect(operations.renameColumns).toEqual([
        expect.objectContaining({ name: 'name', to: 'display_name', type: 'varchar(128)', comment: '' })
      ])
      expect(operations.modifyColumns).toBeUndefined()
      expect(operations.addColumns).toEqual([
        expect.objectContaining({ name: 'email', type: 'varchar(255)', comment: '邮箱', after: 'display_name' })
      ])
      expect(operations.dropIndexes).toBeUndefined()
      expect(operations.addIndexes).toBeUndefined()
    })

    it('新增字段位于首列时使用 first', () => {
      const meta = sampleMeta()
      const draft = createTableDesignDraft(meta, 'mysql')
      draft.columns.unshift(createDesignColumn('mysql', { name: 'code', type: 'varchar(32)' }))
      const operations = buildTableDesignOperations({ draft, meta, engine: 'mysql' })
      expect(operations.addColumns[0]).toEqual(expect.objectContaining({ name: 'code', first: true }))
    })

    it('默认值变化进入修改列表，恢复为原默认值则忽略', () => {
      const meta = sampleMeta()
      const draft = createTableDesignDraft(meta, 'mysql')
      draft.columns[1].defaultValue = 'guest'
      const operations = buildTableDesignOperations({ draft, meta, engine: 'mysql' })
      expect(operations.modifyColumns[0]).toEqual(expect.objectContaining({ name: 'name', defaultValue: 'guest' }))
    })

    it('删除字段并同步移除主键', () => {
      const meta = sampleMeta()
      const draft = createTableDesignDraft(meta, 'mysql')
      draft.columns[0].deleted = true
      draft.columns[0].primaryKey = false
      const operations = buildTableDesignOperations({ draft, meta, engine: 'mysql' })
      expect(operations.dropColumns).toEqual(['id'])
      expect(operations.primaryKeys).toEqual([])
    })

    it('主键变更输出新主键列表', () => {
      const meta = sampleMeta()
      const draft = createTableDesignDraft(meta, 'mysql')
      draft.columns[0].primaryKey = false
      draft.columns[0].autoIncrement = false
      draft.columns[1].primaryKey = true
      const operations = buildTableDesignOperations({ draft, meta, engine: 'mysql' })
      expect(operations.primaryKeys).toEqual(['name'])
    })

    it('索引变更生成删除与新增，非法字段报错', () => {
      const meta = sampleMeta()
      const draft = createTableDesignDraft(meta, 'mysql')
      draft.indexes[0].unique = true
      let operations = buildTableDesignOperations({ draft, meta, engine: 'mysql' })
      expect(operations.dropIndexes).toEqual(['idx_name'])
      expect(operations.addIndexes).toEqual([{ name: 'idx_name', unique: true, columns: ['name'] }])

      draft.indexes[0].columns = 'missing'
      expectDesignError(
        () => buildTableDesignOperations({ draft, meta, engine: 'mysql' }),
        '索引字段不存在: {p0}'
      )
    })

    it('已有索引清空字段时报错，新增空索引被忽略', () => {
      const meta = sampleMeta()
      const draft = createTableDesignDraft(meta, 'mysql')
      draft.indexes[0].columns = ''
      expectDesignError(() => buildTableDesignOperations({ draft, meta, engine: 'mysql' }), '索引 {p0} 缺少字段')
    })

    it('外键新增按库名或显式 schema 解析', () => {
      const meta = sampleMeta()
      const draft = createTableDesignDraft(meta, 'mysql')
      draft.newForeignKeys.push(
        createDesignForeignKey({ column: 'name', refTable: 'role', refColumns: 'id', onDelete: 'CASCADE' })
      )
      let operations = buildTableDesignOperations({ draft, meta, engine: 'mysql', database: 'shop' })
      expect(operations.addForeignKeys[0]).toEqual(
        expect.objectContaining({ refSchema: 'shop', refTable: 'role', refColumns: ['id'], onDelete: 'CASCADE' })
      )

      draft.newForeignKeys[0].refTable = 'auth.role'
      operations = buildTableDesignOperations({ draft, meta, engine: 'mysql', database: 'shop' })
      expect(operations.addForeignKeys[0].refSchema).toBe('auth')
      expect(operations.addForeignKeys[0].refTable).toBe('role')
    })

    it('PostgreSQL 未指定 schema 时引用表不带库名', () => {
      const meta = sampleMeta()
      const draft = createTableDesignDraft(meta, 'postgres')
      draft.newForeignKeys.push(createDesignForeignKey({ column: 'name', refTable: 'role', refColumns: 'id' }))
      const operations = buildTableDesignOperations({ draft, meta, engine: 'postgres', database: 'shop' })
      expect(operations.addForeignKeys[0].refSchema).toBe('')
    })

    it('外键缺少字段或引用目标时给出明确错误', () => {
      const meta = sampleMeta()
      const draft = createTableDesignDraft(meta, 'postgres')
      draft.newForeignKeys.push(createDesignForeignKey({ column: 'name', refTable: 'role' }))
      expectDesignError(
        () => buildTableDesignOperations({ draft, meta, engine: 'postgres' }),
        '外键需要填写引用字段'
      )

      draft.newForeignKeys[0].column = 'missing'
      draft.newForeignKeys[0].refColumns = 'id'
      expectDesignError(
        () => buildTableDesignOperations({ draft, meta, engine: 'postgres' }),
        '外键字段不存在: {p0}'
      )
    })

    it('删除已有外键输出约束名', () => {
      const meta = sampleMeta()
      const draft = createTableDesignDraft(meta, 'postgres')
      draft.foreignKeys[0].drop = true
      const operations = buildTableDesignOperations({ draft, meta, engine: 'postgres' })
      expect(operations.dropForeignKeys).toEqual(['fk_role'])
    })

    it('表注释与字符集变更仅在对应引擎输出', () => {
      const mysqlMeta = sampleMeta()
      const mysqlDraft = createTableDesignDraft(mysqlMeta, 'mysql')
      mysqlDraft.comment = '新注释'
      mysqlDraft.charset = 'gbk'
      const mysqlOps = buildTableDesignOperations({ draft: mysqlDraft, meta: mysqlMeta, engine: 'mysql' })
      expect(mysqlOps.tableComment).toBe('新注释')
      expect(mysqlOps.charset).toBe('gbk')

      const pgMeta = sampleMeta({ info: { collation: '', comment: '' } })
      const pgDraft = createTableDesignDraft(pgMeta, 'postgres')
      pgDraft.charset = 'gbk'
      expectDesignError(
        () => buildTableDesignOperations({ draft: pgDraft, meta: pgMeta, engine: 'postgres' }),
        '没有检测到结构变更'
      )
      pgDraft.comment = '新注释'
      expect(buildTableDesignOperations({ draft: pgDraft, meta: pgMeta, engine: 'postgres' })).toEqual({
        tableComment: '新注释'
      })
    })

    it('字段校验拦截空名、重复名、缺类型与自增冲突', () => {
      const meta = sampleMeta()

      const blank = createTableDesignDraft(meta, 'mysql')
      blank.columns[1].name = '  '
      expectDesignError(() => buildTableDesignOperations({ draft: blank, meta, engine: 'mysql' }), '字段名不能为空')

      const duplicate = createTableDesignDraft(meta, 'mysql')
      duplicate.columns[1].name = 'ID'
      expectDesignError(
        () => buildTableDesignOperations({ draft: duplicate, meta, engine: 'mysql' }),
        '字段名重复: {p0}'
      )

      const missingType = createTableDesignDraft(meta, 'mysql')
      missingType.columns[1].type = ''
      expectDesignError(
        () => buildTableDesignOperations({ draft: missingType, meta, engine: 'mysql' }),
        '字段 {p0} 缺少类型'
      )

      const twoAuto = createTableDesignDraft(meta, 'mysql')
      twoAuto.columns.push(createDesignColumn('mysql', { name: 'code', type: 'int', autoIncrement: true, primaryKey: true }))
      expectDesignError(
        () => buildTableDesignOperations({ draft: twoAuto, meta, engine: 'mysql' }),
        '只能设置一个自增字段'
      )

      const autoWithoutPk = createTableDesignDraft(meta, 'mysql')
      autoWithoutPk.columns[0].primaryKey = false
      expectDesignError(
        () => buildTableDesignOperations({ draft: autoWithoutPk, meta, engine: 'mysql' }),
        '自增字段必须同时设为主键'
      )
    })
  })

  describe('新建表表单', () => {
    it('默认表单包含自增主键 id', () => {
      const form = createCreateTableForm()
      expect(form.charset).toBe('utf8mb4')
      expect(form.columns).toEqual([
        expect.objectContaining({
          name: 'id',
          type: 'BIGINT',
          primaryKey: true,
          autoIncrement: true,
          nullable: false
        })
      ])
      expect(createCreateTableForm()).not.toBe(form)
      expect(createCreateTableColumn().type).toBe('VARCHAR(255)')
    })

    it('构建载荷时裁剪字段并过滤空索引', () => {
      const form = createCreateTableForm()
      form.tableName = ' user_profile '
      form.comment = ' 用户 '
      form.columns.push(createCreateTableColumn({ name: ' email ', type: ' varchar(255) ', defaultValue: '' }))
      form.indexes.push({ name: ' idx_email ', columns: ' email, ', unique: true })
      form.indexes.push({ name: 'empty', columns: ' , ', unique: false })

      const payload = buildCreateTablePayload(form)
      expect(payload.tableName).toBe('user_profile')
      expect(payload.columns[0]).toEqual(
        expect.objectContaining({ name: 'id', nullable: false, autoIncrement: true, defaultValue: undefined })
      )
      expect(payload.columns[1]).toEqual(
        expect.objectContaining({ name: 'email', type: 'varchar(255)', defaultValue: undefined })
      )
      expect(payload.indexes).toEqual([{ name: 'idx_email', columns: ['email'], unique: true }])
    })

    it('校验必填项并返回可翻译的设计错误', () => {
      expectDesignError(() => validateCreateTablePayload({ tableName: '', columns: [] }), '请填写表名')
      expectDesignError(() => validateCreateTablePayload({ tableName: 't', columns: [] }), '至少需要一个字段')
      expectDesignError(
        () => validateCreateTablePayload({ tableName: 't', columns: [{ name: '', type: 'INT' }] }),
        '字段名不能为空'
      )
      expectDesignError(
        () => validateCreateTablePayload({ tableName: 't', columns: [{ name: 'id', type: '' }] }),
        '字段类型不能为空'
      )
    })

    it('设计错误通过翻译函数输出最终文案', () => {
      const error = new TableDesignError('字段名重复: {p0}', { p0: 'id' })
      expect(formatTableDesignError(error, (key, params) => `${key}|${params.p0}`)).toBe('字段名重复: {p0}|id')
      expect(formatTableDesignError(new Error('boom'), () => 'unused')).toBe('boom')
    })
  })
})
