"""API 密钥对称加密仓（PBKDF2-HMAC-SHA256 + SHA256-CTR + Encrypt-then-MAC 认证加密）。"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
from pathlib import Path

from app.config import settings

_VERSION_PREFIX = "ov1:"


def _resolve_master_secret(db_path: str | None = None) -> bytes:
    """获取或持久化生成 32 字节主密钥（保存在数据库同目录 .quant_master.key，权限 0600）。"""
    configured = getattr(settings, "openview_quant_secret", "").strip()
    if configured:
        return hashlib.sha256(f"openview-quant-master:{configured}".encode("utf-8")).digest()

    target_db = Path(os.path.abspath(db_path or settings.openview_db_path))
    key_file = target_db.parent / ".quant_master.key"
    key_file.parent.mkdir(parents=True, exist_ok=True)
    if key_file.is_file():
        raw = key_file.read_bytes().strip()
        if len(raw) >= 32:
            return hashlib.sha256(raw).digest()

    seed = secrets.token_hex(32).encode("ascii")
    tmp_file = key_file.with_suffix(".tmp")
    tmp_file.write_bytes(seed)
    try:
        os.chmod(tmp_file, 0o600)
    except OSError:
        pass
    os.replace(tmp_file, key_file)
    return hashlib.sha256(seed).digest()


def _derive_subkeys(master: bytes, nonce: bytes) -> tuple[bytes, bytes]:
    material = hashlib.pbkdf2_hmac("sha256", master, nonce, 10_000, dklen=64)
    return material[:32], material[32:]


def _xor_keystream(data: bytes, enc_key: bytes, nonce: bytes) -> bytes:
    out = bytearray(len(data))
    blocks = (len(data) + 31) // 32
    for counter in range(blocks):
        blk = hmac.new(enc_key, nonce + counter.to_bytes(8, "big"), hashlib.sha256).digest()
        start = counter * 32
        end = min(len(data), start + 32)
        for idx in range(start, end):
            out[idx] = data[idx] ^ blk[idx - start]
    return bytes(out)


def encrypt_secret(plaintext: str, db_path: str | None = None) -> str:
    """加密敏感字符串，空字符串原样返回空。"""
    clean = (plaintext or "").strip()
    if not clean:
        return ""
    master = _resolve_master_secret(db_path)
    nonce = secrets.token_bytes(16)
    enc_key, mac_key = _derive_subkeys(master, nonce)
    ct = _xor_keystream(clean.encode("utf-8"), enc_key, nonce)
    tag = hmac.new(mac_key, _VERSION_PREFIX.encode("ascii") + nonce + ct, hashlib.sha256).digest()
    n_b64 = base64.urlsafe_b64encode(nonce).decode("ascii")
    c_b64 = base64.urlsafe_b64encode(ct).decode("ascii")
    t_b64 = base64.urlsafe_b64encode(tag).decode("ascii")
    return f"{_VERSION_PREFIX}{n_b64}:{c_b64}:{t_b64}"


def decrypt_secret(token: str, db_path: str | None = None) -> str:
    """解密并校验完整性签名，篡改或密钥不匹配时抛出 ValueError。"""
    clean = (token or "").strip()
    if not clean:
        return ""
    if not clean.startswith(_VERSION_PREFIX):
        raise ValueError("密文格式不受支持")
    parts = clean[len(_VERSION_PREFIX) :].split(":")
    if len(parts) != 3:
        raise ValueError("密文结构损坏")
    try:
        nonce = base64.urlsafe_b64decode(parts[0].encode("ascii"))
        ct = base64.urlsafe_b64decode(parts[1].encode("ascii"))
        tag = base64.urlsafe_b64decode(parts[2].encode("ascii"))
    except Exception as exc:
        raise ValueError("密文编码无效") from exc

    master = _resolve_master_secret(db_path)
    enc_key, mac_key = _derive_subkeys(master, nonce)
    expected_tag = hmac.new(mac_key, _VERSION_PREFIX.encode("ascii") + nonce + ct, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected_tag):
        raise ValueError("密钥校验失败，密文可能已损坏或主密钥已变更")
    return _xor_keystream(ct, enc_key, nonce).decode("utf-8")


def mask_secret(value: str) -> str:
    """生成前端安全展示的脱敏掩码（如 ab12****9f0e）。"""
    s = (value or "").strip()
    if not s:
        return ""
    if len(s) <= 6:
        return f"{s[:1]}****{s[-1:]}" if len(s) >= 2 else "****"
    return f"{s[:4]}****{s[-4:]}"
