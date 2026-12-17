import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ビルディバイド ブライト 一人回し",
  description: "ビルディバイド -ブライト- の一人回し用プレイツール。デッキ入力、自動セットアップ、トリガーチェック、各ゾーン操作に対応。",
  other: {
    "codex-preview": "development",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
