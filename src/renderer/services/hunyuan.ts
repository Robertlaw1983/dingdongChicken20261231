// 腾讯混元客户端
// [Target 5] 两种接入：
//   TokenHub API Key / 腾讯云 TC3 签名（SecretId + SecretKey）
// 安全约束：密钥由主进程从 data/credentials.json 读取并签名，
//   渲染进程只发“要问的话”，接口返回值与主进程都不把密钥暴露给页面。
export async function chat(_message: string): Promise<string> {
  // TODO(Target 5)
  throw new Error('not implemented: chat')
}
