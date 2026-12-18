// Khai báo kiểu cho thư viện vendor CommonJS (xem vendor/README.md).
declare module './vendor/bcrypt.cjs' {
  const bcrypt: {
    genSaltSync: (rounds: number) => string
    hashSync: (text: string, salt: string) => string
    compareSync: (text: string, hash: string) => boolean
  }
  export default bcrypt
}
declare module './vendor/qrcode/browser.cjs' {
  const qrcode: { toString: (text: string, options: object) => Promise<string> }
  export default qrcode
}
