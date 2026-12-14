export default {
  团队共享: 'Team sharing',
  '在团队间共享 Recipe、SQL 模板、邮件模板与知识库来源；导出文件不包含密钥、数据库连接与 MCP 凭据':
    'Share recipes, SQL templates, email templates and knowledge sources across the team; the exported file contains no keys, database connections or MCP credentials',
  导出团队资源: 'Export team resources',
  '将本机的 Recipe、SQL 模板、邮件模板与知识库来源打包为 JSON 文件':
    'Pack local recipes, SQL templates, email templates and knowledge sources into a JSON file',
  导入团队资源: 'Import team resources',
  '选择文件后先预览新增与重复项，确认后再合并；知识库路径不存在时忽略':
    'Preview new and duplicate items before merging; missing knowledge paths are ignored',
  导入团队资源预览: 'Team resource import preview',
  '文件：{p0}': 'File: {p0}',
  'Recipe：新增 {p0} 个 · 跳过重复 {p1} 个': 'Recipes: {p0} new · {p1} duplicates skipped',
  'SQL 模板：新增 {p0} 个 · 跳过相似 {p1} 个': 'SQL templates: {p0} new · {p1} similar skipped',
  'SQL 模板中有 {p0} 个无法解析，将被忽略': '{p0} SQL templates could not be parsed and will be ignored',
  '邮件模板：新增 {p0} 个 · 跳过重复 {p1} 个': 'Email templates: {p0} new · {p1} duplicates skipped',
  '知识库来源：新增 {p0} 个 · 已存在 {p1} 个 · 路径不存在 {p2} 个':
    'Knowledge sources: {p0} new · {p1} existing · {p2} missing paths',
  '导入后合并到当前配置，不会覆盖已有条目。':
    'Items are merged into the current setup; existing entries are never overwritten.',
  '导入预览已过期，请重新选择文件': 'The import preview expired; select the file again',
  没有可导出的团队资源: 'No team resources to export',
  '团队资源超过 2 MB，请精简后再导出': 'Team resources exceed 2 MB; trim them before exporting',
  导出团队资源失败: 'Failed to export team resources',
  '团队资源文件超过 2 MB，无法导入': 'The team resource file exceeds 2 MB and cannot be imported',
  '导入文件不是有效的 JSON': 'The selected file is not valid JSON',
  导入团队资源失败: 'Failed to import team resources',
  '部分团队资源导入失败：{p0}': 'Some team resources failed to import: {p0}',
  导入内容不是有效的团队资源文件: 'The content is not a valid team resource file',
  '团队资源文件版本过高，请升级应用后再导入': 'The team resource file is too new; update the app before importing',
  '已导出 {p0} 个 Recipe、{p1} 个 SQL 模板、{p2} 个邮件模板、{p3} 个知识库来源':
    'Exported {p0} recipes, {p1} SQL templates, {p2} email templates and {p3} knowledge sources',
  '导入完成：Recipe {p0}、SQL 模板 {p1}、邮件模板 {p2}、知识库来源 {p3}':
    'Import complete: {p0} recipes, {p1} SQL templates, {p2} email templates, {p3} knowledge sources',
  ' · 跳过 {p0} 个重复项': ' · skipped {p0} duplicates',
  ' · {p0} 个知识库路径不存在': ' · {p0} knowledge paths unavailable',
  '在团队间共享 Recipe、SQL 模板、邮件模板、知识库来源与任务模板；导出文件不包含密钥、数据库连接与 MCP 凭据':
    'Share recipes, SQL templates, email templates, knowledge sources and task templates across the team; the exported file contains no keys, database connections or MCP credentials',
  '将本机的 Recipe、SQL 模板、邮件模板、知识库来源与任务模板打包为 JSON 文件':
    'Pack local recipes, SQL templates, email templates, knowledge sources and task templates into a JSON file',
  '任务模板：新增 {p0} 个 · 跳过重复 {p1} 个': 'Task templates: {p0} new · {p1} duplicates skipped',
  '运行产物：新增 {p0} 个 · 已存在 {p1} 个': 'Run outputs: {p0} new · {p1} already present',
  '在团队间共享 Recipe、SQL 模板、邮件模板、知识库来源与任务模板；Output 资源包请在任务总览的产物详情导出。导出文件不包含密钥、数据库连接与 MCP 凭据':
    'Share recipes, SQL templates, email templates, knowledge sources and task templates across the team. Export Output packages from the output detail in the task overview. Exported files contain no keys, database connections or MCP credentials.',
  '导入完成：Recipe {p0}、SQL 模板 {p1}、邮件模板 {p2}、知识库来源 {p3}、任务模板 {p4}、运行产物 {p5}':
    'Import complete: {p0} recipes, {p1} SQL templates, {p2} email templates, {p3} knowledge sources, {p4} task templates, {p5} run outputs',
  '签名校验：已通过': 'Signature: verified',
  团队签名: 'Team signing',
  '已配置签名密钥，导出团队资源时会自动签名；接收方需将团队公钥保存为 managed-profile.pub。':
    'A signing key is configured; exported team resources are signed automatically. Recipients must save the team public key as managed-profile.pub.',
  '尚未配置签名密钥。生成后将用于签名团队资源导出。':
    'A signing key is not configured yet. Generate one to sign exported team resources.',
  生成签名密钥: 'Generate signing key',
  复制公钥: 'Copy public key',
  生成签名密钥失败: 'Failed to generate the signing key',
  '已生成团队签名密钥，请复制公钥并分发给接收方':
    'Team signing key generated. Copy the public key and distribute it to recipients.',
  已复制团队公钥: 'Team public key copied',
  '签名校验：未签名': 'Signature: unsigned',
  '团队资源带有签名，但本机缺少团队签名公钥（managed-profile.pub）':
    'This team resource is signed, but the team signing public key (managed-profile.pub) is missing on this device',
  团队资源签名校验失败: 'Team resource signature verification failed',
  团队资源签名格式无效: 'Team resource signature format is invalid',
  '已导出 {p0} 个 Recipe、{p1} 个 SQL 模板、{p2} 个邮件模板、{p3} 个知识库来源、{p4} 个任务模板':
    'Exported {p0} recipes, {p1} SQL templates, {p2} email templates, {p3} knowledge sources and {p4} task templates',
  '导入完成：Recipe {p0}、SQL 模板 {p1}、邮件模板 {p2}、知识库来源 {p3}、任务模板 {p4}':
    'Import complete: {p0} recipes, {p1} SQL templates, {p2} email templates, {p3} knowledge sources, {p4} task templates'
}
