// Logo ONTA: Logo = biểu tượng + chữ; Mark = chỉ biểu tượng vòng tròn.
import logo from "../assets/brand/onta-logo.png";
import logoLight from "../assets/brand/onta-logo-light.png";
import mark from "../assets/brand/onta-mark.png";

export const BRAND = "ONTA";

export function Logo({ height = 34, light = false, className = "" }) {
  return <img src={light ? logoLight : logo} alt={BRAND} className={`brand-logo ${className}`} style={{ height, width: "auto" }} />;
}

export function Mark({ size = 36, className = "" }) {
  return <img src={mark} alt={BRAND} className={`brand-mark-img ${className}`} style={{ width: size, height: size }} />;
}
