const env = import.meta.env || {};

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID
};

/** Có cấu hình Firebase → dùng Firebase thật; không có → chế độ demo (localStorage). */
export const isFirebaseEnabled = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

/** Thanh toán SePay (VietQR): số tài khoản + ngân hàng nhận tiền là thông tin công khai, đặt ở biến môi trường Vercel. */
export const payConfig = { bank: env.VITE_PAY_BANK || "", acc: env.VITE_PAY_ACC || "", holder: env.VITE_PAY_HOLDER || "" };
export const isPaymentEnabled = Boolean(payConfig.bank && payConfig.acc);
