import { vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import LoginDialog from "../../LoginDialog";
import { setLang, strings, translate } from "../strings";

const mockLogin = vi.fn();
const mockAuthFetch = vi.fn();

vi.mock("../auth", () => ({
  useAuth: () => ({ login: mockLogin, logout: vi.fn(), username: null }),
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
  utf8ToBase64: (value: string) => {
    const bytes = new TextEncoder().encode(value);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  },
}));

beforeEach(() => {
  setLang("zh");
  mockLogin.mockReset();
  mockAuthFetch.mockReset();
});

describe("LoginDialog", () => {
  test("空账号密码不提交", () => {
    render(<LoginDialog />);
    fireEvent.click(screen.getByText(strings.login));
    expect(mockAuthFetch).not.toHaveBeenCalled();
  });

  test("登录成功写入凭据", async () => {
    mockAuthFetch.mockResolvedValue(Response.json({ nonce: "handle" }));
    render(<LoginDialog />);

    fireEvent.change(screen.getByLabelText(strings.username), { target: { value: "user" } });
    fireEvent.change(screen.getByLabelText(strings.password), { target: { value: "pass" } });
    fireEvent.click(screen.getByText(strings.login));

    await waitFor(() =>
      expect(mockLogin).toHaveBeenCalledWith({
        username: "user",
        password: "",
        session: "handle",
      })
    );
    expect(mockAuthFetch).toHaveBeenCalled();
  });

  test("凭据错误显示提示", async () => {
    mockAuthFetch.mockResolvedValue({ ok: false, status: 401 } as unknown as Response);
    render(<LoginDialog />);

    fireEvent.change(screen.getByLabelText(strings.username), { target: { value: "user" } });
    fireEvent.change(screen.getByLabelText(strings.password), { target: { value: "bad" } });
    fireEvent.click(screen.getByText(strings.login));

    await waitFor(() =>
      expect(screen.getByText(translate("wrongCredentials"))).toBeInTheDocument()
    );
    expect(mockLogin).not.toHaveBeenCalled();
  });

  test("网络错误显示提示", async () => {
    mockAuthFetch.mockRejectedValue(new Error("network"));
    render(<LoginDialog />);

    fireEvent.change(screen.getByLabelText(strings.username), { target: { value: "user" } });
    fireEvent.change(screen.getByLabelText(strings.password), { target: { value: "pass" } });
    fireEvent.click(screen.getByText(strings.login));

    await waitFor(() =>
      expect(screen.getByText(translate("networkError"))).toBeInTheDocument()
    );
  });
});
