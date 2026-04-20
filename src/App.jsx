import { useState, useEffect, useMemo, useCallback, createContext, useContext } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMapEvents, useMap } from "react-leaflet";
import L from "leaflet";

import { PARQUES_SEED, EVENTOS_SEED } from "./data/parquesSeed.js";

// =====================================================================
// CONFIG — Campo Grande, MS
// =====================================================================
const CG_CENTER = [-20.4697, -54.6201];
const CG_ZOOM = 13;

const TIPO_CONFIG = {
  publico:         { label: "Públicos",        cor: "#2D6A4F", corClaro: "#D8F3DC", icone: "🌳", marcador: "🌳", descricao: "Gratuitos, em espaços públicos" },
  privado_gratis:  { label: "Privados Grátis", cor: "#7B4F00", corClaro: "#FFF3CD", icone: "🍽️", marcador: "🍽️", descricao: "Em restaurantes/comércios — grátis com consumação" },
  pago:            { label: "Pagos",           cor: "#8B1A1A", corClaro: "#FFE5E5", icone: "🎠", marcador: "🎠", descricao: "Acesso mediante taxa" },
};

const CONSERVACAO_OPTIONS = ["ótimo", "bom", "regular", "ruim"];

const STORAGE_KEYS = {
  parques:     "rp_parques_v1",
  eventos:     "rp_eventos_v1",
  avaliacoes:  "rp_avaliacoes_v1",
  favoritos:   "rp_favoritos_v1",
  intencoes:   "rp_intencoes_v1",
  usuario:     "rp_usuario_v1",
  auth:        "rp_auth_v1",
  users:       "rp_users_v1",
};

// Usuário admin padrão para permitir edição desde o primeiro acesso.
// Troque por algo seu na primeira oportunidade.
const DEFAULT_ADMIN = { email: "admin@santanatintas.com.br", password: "admin123", name: "Admin", role: "admin" };

// =====================================================================
// STORAGE HELPERS
// =====================================================================
const storage = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { console.warn("storage.set failed", e); }
  },
};

// =====================================================================
// AUTH CONTEXT (local)
// =====================================================================
const AuthContext = createContext(null);

const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => storage.get(STORAGE_KEYS.auth, null));
  const [loading, setLoading] = useState(false);

  // Garante que exista pelo menos o admin padrão no "banco" local
  useEffect(() => {
    const users = storage.get(STORAGE_KEYS.users, []);
    if (!users.find(u => u.email === DEFAULT_ADMIN.email)) {
      storage.set(STORAGE_KEYS.users, [...users, DEFAULT_ADMIN]);
    }
  }, []);

  const login = useCallback(async (email, password) => {
    const users = storage.get(STORAGE_KEYS.users, []);
    const found = users.find(u => u.email === email && u.password === password);
    if (!found) throw new Error("Email ou senha inválidos.");
    const session = { email: found.email, name: found.name, role: found.role || "user" };
    storage.set(STORAGE_KEYS.auth, session);
    setUser(session);
    return session;
  }, []);

  const register = useCallback(async (name, email, password) => {
    const users = storage.get(STORAGE_KEYS.users, []);
    if (users.find(u => u.email === email)) throw new Error("Este email já está cadastrado.");
    const newUser = { name, email, password, role: "user" };
    storage.set(STORAGE_KEYS.users, [...users, newUser]);
    const session = { email, name, role: "user" };
    storage.set(STORAGE_KEYS.auth, session);
    setUser(session);
    return session;
  }, []);

  const logout = useCallback(async () => {
    localStorage.removeItem(STORAGE_KEYS.auth);
    setUser(null);
  }, []);

  const contextValue = useMemo(() => ({ user, loading, login, register, logout }), [user, loading, login, register, logout]);

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
};

const useAuth = () => useContext(AuthContext);

// =====================================================================
// ÍCONES LEAFLET
// =====================================================================
const iconCache = {};
const criarIcone = (tipo) => {
  if (iconCache[tipo]) return iconCache[tipo];
  const conf = TIPO_CONFIG[tipo] || TIPO_CONFIG.publico;
  iconCache[tipo] = L.divIcon({
    className: "custom-marker",
    html: `<div style="background:${conf.cor};border-radius:50%;width:38px;height:38px;display:flex;align-items:center;justify-content:center;font-size:20px;border:3px solid #F4E4C1;box-shadow:0 0 12px ${conf.cor}88,0 4px 8px rgba(0,0,0,0.3);cursor:pointer;">${conf.marcador}</div>`,
    iconSize: [38, 38], iconAnchor: [19, 19], popupAnchor: [0, -22],
  });
  return iconCache[tipo];
};

const novoIconeInstance = L.divIcon({
  className: "custom-marker",
  html: `<div style="background:#E53E3E;border-radius:50%;width:38px;height:38px;display:flex;align-items:center;justify-content:center;font-size:20px;border:3px solid #FFF;box-shadow:0 0 16px #E53E3E88;animation:pulse 1.5s infinite;">📍</div>`,
  iconSize: [38, 38], iconAnchor: [19, 19],
});
const criarIconeNovo = () => novoIconeInstance;

// =====================================================================
// COMPONENTES VISUAIS
// =====================================================================
const StarRating = ({ nota, size = 13, editable = false, onChange }) => {
  const [hover, setHover] = useState(0);
  const full = Math.floor(hover || nota);
  const half = !hover && (nota % 1 >= 0.5);
  return (
    <span style={{ color: "#C9860A", fontSize: size, cursor: editable ? "pointer" : "default" }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} onMouseEnter={() => editable && setHover(i)} onMouseLeave={() => editable && setHover(0)} onClick={() => editable && onChange && onChange(i)}>
          {i <= (hover || full) ? "★" : (!hover && i === full + 1 && half) ? "½" : "☆"}
        </span>
      ))}
    </span>
  );
};

const Badge = ({ children, cor, corClaro }) => (
  <span style={{ background: corClaro, color: cor, border: `1px solid ${cor}`, borderRadius: 20, padding: "2px 10px", fontSize: 11, fontWeight: 700, fontFamily: "'Cinzel', serif" }}>{children}</span>
);

const ConservacaoTag = ({ status }) => {
  const map = { "ótimo": { cor: "#1B6B3A", bg: "#D4EDDA", emoji: "✨" }, "bom": { cor: "#375A9A", bg: "#D6E4F7", emoji: "👍" }, "regular": { cor: "#8B6914", bg: "#FFF3CD", emoji: "⚠️" }, "ruim": { cor: "#7B1A1A", bg: "#FFE5E5", emoji: "🔴" } };
  const s = map[status] || map.regular;
  return <span style={{ background: s.bg, color: s.cor, border: `1px solid ${s.cor}55`, borderRadius: 20, padding: "2px 9px", fontSize: 11, fontWeight: 700 }}>{s.emoji} {status.charAt(0).toUpperCase() + status.slice(1)}</span>;
};

const BadgeDestaque = () => (
  <div style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "linear-gradient(135deg, #FFD700, #FFA500)", color: "#3B1F07", borderRadius: 20, padding: "3px 10px", fontSize: 10, fontWeight: 700, fontFamily: "'Cinzel', serif", boxShadow: "0 2px 8px #FFD70066", letterSpacing: 0.5 }}>
    ⭐ PARCEIRO DESTAQUE
  </div>
);

// Banner de anúncio — slot monetização
const BANNER_ATIVO = false;
const SlotAnuncio = () => {
  if (!BANNER_ATIVO) return null;
  return (
    <div style={{ background: "linear-gradient(135deg, #FFF8E7, #FFF3CD)", border: "2px dashed #C9A968", borderRadius: 14, padding: "12px 16px", marginBottom: 14, textAlign: "center", position: "relative" }}>
      <div style={{ position: "absolute", top: 4, right: 8, fontSize: 8, color: "#C9A968", fontFamily: "'Cinzel', serif", letterSpacing: 1 }}>PUBLICIDADE</div>
      <div style={{ fontSize: 24, marginBottom: 4 }}>📢</div>
      <div style={{ fontFamily: "'Cinzel', serif", fontSize: 11, color: "#8B6914", fontWeight: 700 }}>Anuncie seu espaço aqui!</div>
      <div style={{ fontFamily: "'Lora', serif", fontSize: 10, color: "#9C7A52", marginTop: 2 }}>Alcance famílias de Campo Grande</div>
    </div>
  );
};

// =====================================================================
// AUTH MODAL
// =====================================================================
const AuthModal = ({ onClose }) => {
  const { login, register } = useAuth();
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      if (mode === "login") await login(email, password);
      else await register(name, email, password);
      onClose();
    } catch (err) {
      setError(err.message || "Algo deu errado.");
    } finally { setLoading(false); }
  };

  const inputStyle = { width: "100%", padding: "12px 14px", borderRadius: 10, border: "2px solid #C9A968", fontFamily: "'Lora', serif", fontSize: 13, background: "#FFF", boxSizing: "border-box" };

  return (
    <div style={{ position: "fixed", inset: 0, background: "#3B1F07AA", backdropFilter: "blur(4px)", zIndex: 1200, display: "flex", alignItems: "center", justifyContent: "center" }} onClick={onClose}>
      <div style={{ background: "linear-gradient(180deg, #FEFAE8, #F5E9C8)", borderRadius: 20, padding: "28px 24px", maxWidth: 400, width: "90%", boxShadow: "0 16px 48px #3B1F0744", border: "3px solid #8B5E3C66" }} onClick={e => e.stopPropagation()}>
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>🔐</div>
          <h2 style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 20, color: "#3B1F07", margin: 0 }}>{mode === "login" ? "Entrar" : "Cadastrar"}</h2>
          <p style={{ fontFamily: "'Lora', serif", fontSize: 11, color: "#8B6914", marginTop: 6 }}>
            Admin padrão: admin@santanatintas.com.br / admin123
          </p>
        </div>
        {error && <div style={{ background: "#FFE5E5", color: "#8B1A1A", borderRadius: 10, padding: "8px 12px", marginBottom: 12, fontSize: 12 }}>{error}</div>}
        <form onSubmit={handleSubmit}>
          {mode === "register" && <div style={{ marginBottom: 12 }}><input type="text" placeholder="Nome" value={name} onChange={e => setName(e.target.value)} style={inputStyle} required /></div>}
          <div style={{ marginBottom: 12 }}><input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} style={inputStyle} required /></div>
          <div style={{ marginBottom: 16 }}><input type="password" placeholder="Senha" value={password} onChange={e => setPassword(e.target.value)} style={inputStyle} required /></div>
          <button type="submit" disabled={loading} style={{ width: "100%", background: "linear-gradient(135deg, #8B5E3C, #5C3A1E)", color: "#FFF", border: "none", borderRadius: 12, padding: "14px", fontFamily: "'Cinzel Decorative', cursive", fontSize: 14, fontWeight: 700, cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.6 : 1 }}>
            {loading ? "Aguarde..." : mode === "login" ? "Entrar" : "Cadastrar"}
          </button>
        </form>
        <div style={{ textAlign: "center", marginTop: 16, fontFamily: "'Lora', serif", fontSize: 12, color: "#5C3A1E" }}>
          {mode === "login" ? "Não tem conta? " : "Já tem conta? "}
          <button onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }} style={{ background: "none", border: "none", color: "#8B5E3C", fontWeight: 700, cursor: "pointer", textDecoration: "underline", fontFamily: "'Lora', serif", fontSize: 12 }}>
            {mode === "login" ? "Cadastre-se" : "Entre"}
          </button>
        </div>
      </div>
    </div>
  );
};

// =====================================================================
// UPLOAD DE FOTO (armazena em base64 no localStorage)
// =====================================================================
const FotoUpload = ({ parqueId, onUploaded }) => {
  const [uploading, setUploading] = useState(false);

  const handleUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      alert("Imagem muito grande (máx. 2MB).");
      return;
    }
    setUploading(true);
    const reader = new FileReader();
    reader.onload = () => {
      onUploaded(parqueId, reader.result);
      setUploading(false);
    };
    reader.onerror = () => {
      alert("Erro ao ler a imagem.");
      setUploading(false);
    };
    reader.readAsDataURL(file);
  };

  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#2D6A4F", color: "#FFF", borderRadius: 8, padding: "6px 12px", fontFamily: "'Lora', serif", fontSize: 11, cursor: uploading ? "not-allowed" : "pointer", opacity: uploading ? 0.6 : 1 }}>
      📷 {uploading ? "Enviando..." : "Adicionar Foto"}
      <input type="file" accept="image/*" onChange={handleUpload} style={{ display: "none" }} disabled={uploading} />
    </label>
  );
};

const FotosGaleria = ({ fotos }) => {
  if (!fotos || fotos.length === 0) return null;
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontFamily: "'Cinzel', serif", fontSize: 11, color: "#8B6914", marginBottom: 6, letterSpacing: 1 }}>FOTOS ({fotos.length})</div>
      <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
        {fotos.map((url, idx) => (
          <img key={idx} src={url} alt={`Foto ${idx + 1}`} style={{ width: 120, height: 90, objectFit: "cover", borderRadius: 10, border: "2px solid #C9A968", flexShrink: 0 }} />
        ))}
      </div>
    </div>
  );
};

// =====================================================================
// FILTROS AVANÇADOS
// =====================================================================
const FiltrosAvancados = ({ filtros, setFiltros, visivel, setVisivel }) => {
  if (!visivel) return null;
  const inputStyle = { padding: "8px 10px", borderRadius: 8, border: "2px solid #C9A968", fontFamily: "'Lora', serif", fontSize: 12, background: "#FFF", width: "100%" };
  return (
    <div style={{ background: "#FEFAE8", borderRadius: 12, padding: 14, border: "2px solid #C9A96855", marginTop: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div style={{ fontFamily: "'Cinzel', serif", fontSize: 11, color: "#8B6914", letterSpacing: 1 }}>FILTROS AVANÇADOS</div>
        <button onClick={() => setVisivel(false)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 14, color: "#5C3A1E" }}>✕</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
        <div>
          <label style={{ fontFamily: "'Lora', serif", fontSize: 10, color: "#5C3A1E", display: "block", marginBottom: 2 }}>Conservação</label>
          <select value={filtros.conservacao} onChange={e => setFiltros(f => ({ ...f, conservacao: e.target.value }))} style={inputStyle}>
            <option value="">Todas</option>
            {CONSERVACAO_OPTIONS.map(c => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
          </select>
        </div>
        <div>
          <label style={{ fontFamily: "'Lora', serif", fontSize: 10, color: "#5C3A1E", display: "block", marginBottom: 2 }}>Valor</label>
          <select value={filtros.valor} onChange={e => setFiltros(f => ({ ...f, valor: e.target.value }))} style={inputStyle}>
            <option value="">Todos</option>
            <option value="gratuito">Gratuito</option>
            <option value="gratis_consumacao">Grátis c/ consumação</option>
            <option value="pago">Pago</option>
          </select>
        </div>
        <div>
          <label style={{ fontFamily: "'Lora', serif", fontSize: 10, color: "#5C3A1E", display: "block", marginBottom: 2 }}>Faixa Etária</label>
          <select value={filtros.faixaEtaria} onChange={e => setFiltros(f => ({ ...f, faixaEtaria: e.target.value }))} style={inputStyle}>
            <option value="">Todas</option>
            <option value="0-3">Bebês (0-3 anos)</option>
            <option value="3-6">Pequenos (3-6 anos)</option>
            <option value="6-12">Maiores (6-12 anos)</option>
          </select>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 4, fontFamily: "'Lora', serif", fontSize: 11, color: "#5C3A1E", cursor: "pointer" }}>
          <input type="checkbox" checked={filtros.banheiro} onChange={e => setFiltros(f => ({ ...f, banheiro: e.target.checked }))} /> 🚻 Com banheiro
        </label>
      </div>
      {(filtros.conservacao || filtros.valor || filtros.faixaEtaria || filtros.banheiro) && (
        <button onClick={() => setFiltros({ conservacao: "", valor: "", faixaEtaria: "", banheiro: false })} style={{ marginTop: 8, background: "#8B5E3C22", border: "none", borderRadius: 8, padding: "6px 12px", fontFamily: "'Lora', serif", fontSize: 11, cursor: "pointer", color: "#5C3A1E" }}>
          Limpar filtros
        </button>
      )}
    </div>
  );
};

// =====================================================================
// PARQUE CARD
// =====================================================================
const ParqueCard = ({ parque, onClick, isFavorito, isIntencao }) => {
  const conf = TIPO_CONFIG[parque.tipo];
  const isDestaque = parque.destaque === true;
  return (
    <div onClick={() => onClick(parque)} style={{
      background: isDestaque ? "linear-gradient(135deg, #FFFDF0 60%, #FFF8DC)" : "linear-gradient(135deg, #FEFAE8 60%, #F5E9C8)",
      border: isDestaque ? "2.5px solid #FFD700" : `2px solid ${conf.cor}44`,
      borderRadius: 16, padding: "14px 16px", marginBottom: 12, cursor: "pointer",
      boxShadow: isDestaque ? "3px 4px 16px #FFD70044, 0 0 0 1px #FFD70022" : "3px 4px 12px #8B5E3C22",
      position: "relative", overflow: "hidden", transition: "transform 0.15s, box-shadow 0.15s",
    }}
      onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = "5px 8px 20px #8B5E3C33"; }}
      onMouseLeave={e => { e.currentTarget.style.transform = ""; e.currentTarget.style.boxShadow = "3px 4px 12px #8B5E3C22"; }}
    >
      {(isFavorito || isIntencao) && (
        <div style={{ position: "absolute", top: 8, right: 8, display: "flex", gap: 4 }}>
          {isFavorito && <span style={{ fontSize: 16 }}>❤️</span>}
          {isIntencao && <span style={{ fontSize: 16 }}>🎯</span>}
        </div>
      )}
      {parque.fotos && parque.fotos.length > 0 && (
        <img src={parque.fotos[0]} alt={parque.nome} style={{ width: "100%", height: 120, objectFit: "cover", borderRadius: 10, marginBottom: 10, border: "2px solid #C9A96844" }} />
      )}
      {isDestaque && <div style={{ marginBottom: 8 }}><BadgeDestaque /></div>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
        <div>
          <div style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 14, fontWeight: 700, color: "#3B1F07", lineHeight: 1.3 }}>{conf.marcador} {parque.nome}</div>
          <div style={{ fontFamily: "'Lora', serif", fontSize: 11, color: "#8B6914", marginTop: 2 }}>📍 {parque.bairro}</div>
        </div>
        <Badge cor={conf.cor} corClaro={conf.corClaro}>{conf.icone} {conf.label}</Badge>
      </div>
      <p style={{ fontFamily: "'Lora', serif", fontSize: 12, color: "#5C3A1E", margin: "6px 0 8px", lineHeight: 1.5 }}>{parque.descricao}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        <span style={{ fontSize: 11, color: "#5C3A1E", background: "#F0D9A8", borderRadius: 20, padding: "2px 9px" }}>👶 {parque.faixaEtaria}</span>
        <span style={{ fontSize: 11, color: parque.valor === "Gratuito" ? "#1B6B3A" : "#5C3A1E", background: "#F0D9A8", borderRadius: 20, padding: "2px 9px", fontWeight: 700 }}>💰 {parque.valor}</span>
        <span style={{ fontSize: 11, color: "#5C3A1E", background: "#F0D9A8", borderRadius: 20, padding: "2px 9px" }}>{parque.banheiro ? "🚻 Banheiro" : "🚫 Sem banheiro"}</span>
        <ConservacaoTag status={parque.conservacao} />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <StarRating nota={parque.nota} />
        <span style={{ fontFamily: "'Cinzel', serif", fontSize: 12, color: "#3B1F07", fontWeight: 700 }}>{parque.nota.toFixed(1)}</span>
        <span style={{ fontSize: 11, color: "#9C7A52" }}>({parque.avaliacoes} avaliações)</span>
      </div>
    </div>
  );
};

// =====================================================================
// MAPA
// =====================================================================
const ClickHandler = ({ onClick }) => { useMapEvents({ click: (e) => onClick(e.latlng) }); return null; };

const FlyToParque = ({ parque }) => {
  const map = useMap();
  useEffect(() => { if (parque) map.flyTo([parque.coords.lat, parque.coords.lng], 16, { duration: 1.2 }); }, [parque, map]);
  return null;
};

const MAP_STYLE = { height: "500px", width: "100%" };

const MapaLeaflet = ({ parques, filtro, onSelect, modoAdicionar, novaCoord, onMapClick, flyTo }) => {
  const visiveis = filtro === "todos" ? parques : parques.filter(p => p.tipo === filtro);
  return (
    <div style={{ borderRadius: 20, overflow: "hidden", border: "4px solid #8B5E3C", boxShadow: "0 8px 32px #8B5E3C44" }}>
      <MapContainer center={CG_CENTER} zoom={CG_ZOOM} style={MAP_STYLE} scrollWheelZoom={true}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {flyTo && <FlyToParque parque={flyTo} />}
        {modoAdicionar && <ClickHandler onClick={onMapClick} />}
        {novaCoord && <Marker position={[novaCoord.lat, novaCoord.lng]} icon={criarIconeNovo()}><Popup>📍 Novo parque aqui!</Popup></Marker>}
        {visiveis.map(p => {
          const conf = TIPO_CONFIG[p.tipo];
          return (
            <Marker key={p.id} position={[p.coords.lat, p.coords.lng]} icon={criarIcone(p.tipo)} eventHandlers={{ click: () => onSelect(p) }}>
              <Popup>
                <div style={{ fontFamily: "'Cinzel', serif", minWidth: 180 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: "#3B1F07", marginBottom: 4 }}>{conf.marcador} {p.nome}</div>
                  <div style={{ fontSize: 11, color: "#8B6914", marginBottom: 6 }}>📍 {p.bairro}</div>
                  <Badge cor={conf.cor} corClaro={conf.corClaro}>{conf.label}</Badge>
                  <div style={{ fontSize: 11, color: "#5C3A1E", marginTop: 6 }}>{p.descricao}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 6 }}>
                    <StarRating nota={p.nota} size={12} /><span style={{ fontSize: 12, fontWeight: 700 }}>{p.nota.toFixed(1)}</span>
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
};

// =====================================================================
// MODAL — detalhes do parque
// =====================================================================
const Modal = ({ parque, onClose, onAvaliar, avaliacoes, isFav, isInt, onToggleFav, onToggleInt, usuarioNome, onVerMapa, onFotoUploaded, onToggleDestaque }) => {
  const { user } = useAuth();
  const [mostrarForm, setMostrarForm] = useState(false);
  const [nota, setNota] = useState(5);
  const [comentario, setComentario] = useState("");
  const [sugestao, setSugestao] = useState("");
  const [enviando, setEnviando] = useState(false);

  if (!parque) return null;
  const conf = TIPO_CONFIG[parque.tipo];

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!usuarioNome) { alert("Insira seu nome no campo do topo!"); return; }
    setEnviando(true);
    await onAvaliar(parque.id, nota, comentario, sugestao);
    setNota(5); setComentario(""); setSugestao(""); setMostrarForm(false); setEnviando(false);
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "#3B1F07AA", backdropFilter: "blur(4px)", zIndex: 1100, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={onClose}>
      <div style={{ background: "linear-gradient(180deg, #FEFAE8, #F5E9C8)", borderRadius: "24px 24px 0 0", padding: "24px 20px 36px", maxWidth: 480, width: "100%", maxHeight: "85vh", overflowY: "auto", border: `3px solid ${conf.cor}66`, borderBottom: "none", boxShadow: "0 -8px 40px #3B1F0744", position: "relative" }} onClick={e => e.stopPropagation()}>
        <div style={{ position: "absolute", top: 10, left: "50%", transform: "translateX(-50%)", width: 48, height: 5, borderRadius: 3, background: conf.cor + "88" }} />
        <div style={{ marginTop: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 16, fontWeight: 700, color: "#3B1F07", flex: 1, paddingRight: 8, lineHeight: 1.4 }}>{conf.marcador} {parque.nome}</div>
            <button onClick={onClose} style={{ background: "#8B5E3C22", border: "none", borderRadius: "50%", width: 30, height: 30, cursor: "pointer", fontSize: 14, color: "#5C3A1E", fontWeight: 700 }}>✕</button>
          </div>
          <div style={{ fontFamily: "'Lora', serif", fontSize: 12, color: "#8B6914", marginTop: 4, marginBottom: 12 }}>📍 {parque.bairro} • Campo Grande, MS</div>
          <Badge cor={conf.cor} corClaro={conf.corClaro}>{conf.icone} {conf.label} — {conf.descricao}</Badge>

          <FotosGaleria fotos={parque.fotos} />
          {user && <div style={{ marginBottom: 14, marginTop: 10 }}><FotoUpload parqueId={parque.id} onUploaded={onFotoUploaded} /></div>}

          <p style={{ fontFamily: "'Lora', serif", fontSize: 13, color: "#5C3A1E", margin: "10px 0", lineHeight: 1.7 }}>{parque.descricao}</p>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
            {[
              { label: "Faixa etária", valor: parque.faixaEtaria, emoji: "👶" },
              { label: "Valor", valor: parque.valor, emoji: "💰" },
              { label: "Banheiro", valor: parque.banheiro ? "Disponível" : "Não tem", emoji: "🚻" },
              { label: "Conservação", valor: parque.conservacao, emoji: "🔧" },
            ].map(item => (
              <div key={item.label} style={{ background: "#F0D9A866", borderRadius: 12, padding: "10px 12px", border: "1px solid #C9A96844" }}>
                <div style={{ fontSize: 18, marginBottom: 3 }}>{item.emoji}</div>
                <div style={{ fontFamily: "'Lora', serif", fontSize: 10, color: "#9C7A52", marginBottom: 2 }}>{item.label}</div>
                <div style={{ fontFamily: "'Cinzel', serif", fontSize: 12, color: "#3B1F07", fontWeight: 700 }}>{item.valor}</div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, background: "#FFF8E7", borderRadius: 12, padding: "10px 14px", border: "1px solid #C9A96844" }}>
            <div style={{ fontSize: 24 }}>⭐</div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <StarRating nota={parque.nota} />
                <span style={{ fontFamily: "'Cinzel', serif", fontSize: 16, fontWeight: 700, color: "#3B1F07" }}>{parque.nota.toFixed(1)}</span>
              </div>
              <div style={{ fontFamily: "'Lora', serif", fontSize: 11, color: "#9C7A52" }}>Baseado em {parque.avaliacoes} avaliações</div>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <div style={{ fontFamily: "'Cinzel', serif", fontSize: 11, color: "#8B6914", marginBottom: 6, letterSpacing: 1 }}>CARACTERÍSTICAS</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {parque.tags.map(t => <span key={t} style={{ fontSize: 12, color: conf.cor, background: conf.corClaro, borderRadius: 20, padding: "4px 12px", border: `1px solid ${conf.cor}44`, fontFamily: "'Lora', serif" }}>{t}</span>)}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <button onClick={onToggleFav} style={{ flex: 1, background: isFav ? "#DC2626" : "#F0D9A8", color: isFav ? "#FFF" : "#3B1F07", border: "none", borderRadius: 12, padding: "12px", fontFamily: "'Cinzel', serif", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {isFav ? "❤️ Favoritado" : "🤍 Favoritar"}
            </button>
            <button onClick={onToggleInt} style={{ flex: 1, background: isInt ? "#2563EB" : "#F0D9A8", color: isInt ? "#FFF" : "#3B1F07", border: "none", borderRadius: 12, padding: "12px", fontFamily: "'Cinzel', serif", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {isInt ? "🎯 Vou visitar!" : "🗓️ Pretendo ir"}
            </button>
          </div>

          {onToggleDestaque && (
            <div style={{ marginBottom: 12 }}>
              <button onClick={() => onToggleDestaque(parque.id, !parque.destaque)} style={{ width: "100%", background: parque.destaque ? "linear-gradient(135deg, #FFD700, #FFA500)" : "linear-gradient(135deg, #F0D9A8, #E8C87A)", color: "#3B1F07", border: parque.destaque ? "2px solid #FFA500" : "2px dashed #C9A968", borderRadius: 12, padding: "10px", fontFamily: "'Cinzel', serif", fontSize: 12, fontWeight: 700, cursor: "pointer", boxShadow: parque.destaque ? "0 3px 12px #FFD70066" : "none" }}>
                {parque.destaque ? "⭐ Parceiro Destaque ATIVO — Remover" : "☆ Ativar como Parceiro Destaque"}
              </button>
              <div style={{ fontFamily: "'Lora', serif", fontSize: 9, color: "#9C7A52", textAlign: "center", marginTop: 4, fontStyle: "italic" }}>🔒 Visível apenas para administradores</div>
            </div>
          )}

          <button onClick={() => { onVerMapa(parque); onClose(); }} style={{ width: "100%", background: `linear-gradient(135deg, ${conf.cor}, ${conf.cor}CC)`, color: "#FEFAE8", border: "none", borderRadius: 12, padding: "12px", fontFamily: "'Cinzel Decorative', cursive", fontSize: 13, fontWeight: 700, cursor: "pointer", boxShadow: `0 4px 16px ${conf.cor}55`, marginBottom: 16 }}>
            🗺️ Ver no Mapa
          </button>

          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ fontFamily: "'Cinzel', serif", fontSize: 11, color: "#8B6914", letterSpacing: 1 }}>AVALIAÇÕES ({avaliacoes.length})</div>
              <button onClick={() => setMostrarForm(!mostrarForm)} style={{ background: conf.cor, color: "#FFF", border: "none", borderRadius: 8, padding: "6px 12px", fontFamily: "'Lora', serif", fontSize: 11, cursor: "pointer" }}>
                {mostrarForm ? "Cancelar" : "✍️ Avaliar"}
              </button>
            </div>
            {mostrarForm && (
              <form onSubmit={handleSubmit} style={{ background: "#FFF8E7", borderRadius: 12, padding: 12, marginBottom: 12, border: "1px solid #C9A96844" }}>
                <div style={{ marginBottom: 10 }}><label style={{ fontFamily: "'Lora', serif", fontSize: 11, color: "#5C3A1E", display: "block", marginBottom: 4 }}>Sua nota:</label><StarRating nota={nota} size={20} editable onChange={setNota} /></div>
                <div style={{ marginBottom: 10 }}><label style={{ fontFamily: "'Lora', serif", fontSize: 11, color: "#5C3A1E", display: "block", marginBottom: 4 }}>Comentário:</label><textarea value={comentario} onChange={e => setComentario(e.target.value)} placeholder="Como foi?" style={{ width: "100%", minHeight: 60, padding: 8, borderRadius: 8, border: "1px solid #C9A968", fontFamily: "'Lora', serif", fontSize: 12, boxSizing: "border-box" }} /></div>
                <div style={{ marginBottom: 10 }}><label style={{ fontFamily: "'Lora', serif", fontSize: 11, color: "#5C3A1E", display: "block", marginBottom: 4 }}>Sugestão (opcional):</label><textarea value={sugestao} onChange={e => setSugestao(e.target.value)} placeholder="O que melhorar?" style={{ width: "100%", minHeight: 50, padding: 8, borderRadius: 8, border: "1px solid #C9A968", fontFamily: "'Lora', serif", fontSize: 12, boxSizing: "border-box" }} /></div>
                <button type="submit" disabled={enviando} style={{ width: "100%", background: conf.cor, color: "#FFF", border: "none", borderRadius: 8, padding: "10px", fontFamily: "'Cinzel', serif", fontSize: 12, fontWeight: 700, cursor: enviando ? "not-allowed" : "pointer", opacity: enviando ? 0.6 : 1 }}>{enviando ? "Enviando..." : "Enviar"}</button>
              </form>
            )}
            {avaliacoes.length > 0 ? (
              <div style={{ maxHeight: 250, overflowY: "auto" }}>
                {avaliacoes.map((av) => (
                  <div key={av.id} style={{ background: "#FFF", borderRadius: 10, padding: 10, marginBottom: 8, border: "1px solid #E5D5B7" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                      <div><div style={{ fontFamily: "'Cinzel', serif", fontSize: 12, fontWeight: 700, color: "#3B1F07" }}>{av.usuarioNome}</div><StarRating nota={av.nota} size={11} /></div>
                      <div style={{ fontFamily: "'Lora', serif", fontSize: 9, color: "#9C7A52" }}>{new Date(av.timestamp).toLocaleDateString('pt-BR')}</div>
                    </div>
                    {av.comentario && <p style={{ fontFamily: "'Lora', serif", fontSize: 11, color: "#5C3A1E", margin: "4px 0", lineHeight: 1.5 }}>{av.comentario}</p>}
                    {av.sugestao && <p style={{ fontFamily: "'Lora', serif", fontSize: 10, color: "#8B6914", margin: "4px 0", fontStyle: "italic", background: "#FFF8E7", padding: "6px", borderRadius: 6 }}>💡 {av.sugestao}</p>}
                  </div>
                ))}
              </div>
            ) : <div style={{ textAlign: "center", padding: "16px 0", color: "#9C7A52", fontFamily: "'Lora', serif", fontSize: 12 }}>Seja o primeiro a avaliar! ⭐</div>}
          </div>
        </div>
      </div>
    </div>
  );
};

// =====================================================================
// RANKING
// =====================================================================
const RankingTab = ({ parques, onSelectParque }) => (
  <div>
    <div style={{ background: "linear-gradient(135deg, #8B5E3C, #5C3A1E)", borderRadius: 16, padding: 20, marginBottom: 20, textAlign: "center", color: "#FFF" }}>
      <div style={{ fontSize: 32, marginBottom: 8 }}>🏆</div>
      <h2 style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 20, margin: 0, marginBottom: 6 }}>Top 10 Parques</h2>
      <p style={{ fontFamily: "'Lora', serif", fontSize: 13, margin: 0, opacity: 0.9 }}>Os melhores avaliados pelos aventureiros</p>
    </div>
    {parques.map((parque, index) => {
      const conf = TIPO_CONFIG[parque.tipo];
      const podio = index < 3;
      const medals = ["🥇", "🥈", "🥉"];
      return (
        <div key={parque.id} onClick={() => onSelectParque(parque)} style={{
          background: podio ? `linear-gradient(135deg, ${conf.corClaro}, #FEFAE8)` : "#FEFAE8",
          border: podio ? `3px solid ${conf.cor}` : `2px solid ${conf.cor}44`,
          borderRadius: 16, padding: 16, marginBottom: 12, cursor: "pointer", transition: "transform 0.15s",
        }} onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-2px)"; }} onMouseLeave={e => { e.currentTarget.style.transform = ""; }}>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <div style={{ textAlign: "center", minWidth: 50 }}>
              <div style={{ fontSize: podio ? 36 : 22, fontFamily: "'Cinzel', serif", fontWeight: 700, color: "#3B1F07" }}>{podio ? medals[index] : `#${index + 1}`}</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: "#3B1F07" }}>⭐ {parque.nota.toFixed(1)}</div>
              <div style={{ fontSize: 9, color: "#9C7A52" }}>{parque.avaliacoes} aval.</div>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 15, fontWeight: 700, color: "#3B1F07", marginBottom: 4 }}>{conf.marcador} {parque.nome}</div>
              <div style={{ fontFamily: "'Lora', serif", fontSize: 11, color: "#8B6914", marginBottom: 6 }}>📍 {parque.bairro}</div>
              <Badge cor={conf.cor} corClaro={conf.corClaro}>{conf.icone} {conf.label}</Badge>
            </div>
          </div>
        </div>
      );
    })}
  </div>
);

// =====================================================================
// FORM ADICIONAR PARQUE
// =====================================================================
const FormAdicionarParque = ({ coord, onSalvar, onCancelar }) => {
  const [nome, setNome] = useState(""); const [tipo, setTipo] = useState("publico");
  const [bairro, setBairro] = useState(""); const [descricao, setDescricao] = useState("");
  const [faixaEtaria, setFaixaEtaria] = useState(""); const [valor, setValor] = useState("Gratuito");
  const [banheiro, setBanheiro] = useState(true); const [conservacao, setConservacao] = useState("bom");
  const [tagsStr, setTagsStr] = useState(""); const [salvando, setSalvando] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!nome || !bairro || !descricao) { alert("Preencha os campos obrigatórios!"); return; }
    setSalvando(true);
    await onSalvar({ nome, tipo, bairro, descricao, faixaEtaria: faixaEtaria || "Todas", valor, banheiro, conservacao, tags: tagsStr.split(",").map(t => t.trim()).filter(Boolean), coords: { lat: coord.lat, lng: coord.lng } });
    setSalvando(false);
  };

  const inputStyle = { width: "100%", padding: "10px 12px", borderRadius: 10, border: "2px solid #C9A968", fontFamily: "'Lora', serif", fontSize: 13, background: "#FFF", boxSizing: "border-box" };

  return (
    <div style={{ background: "linear-gradient(135deg, #FEFAE8 60%, #F5E9C8)", borderRadius: 16, padding: 20, border: "2px solid #8B5E3C44" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h3 style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 16, color: "#3B1F07", margin: 0 }}>📍 Novo Parque</h3>
        <button onClick={onCancelar} style={{ background: "#8B5E3C22", border: "none", borderRadius: "50%", width: 30, height: 30, cursor: "pointer", fontSize: 14, color: "#5C3A1E", fontWeight: 700 }}>✕</button>
      </div>
      <div style={{ background: "#D4EDDA", borderRadius: 10, padding: "8px 12px", marginBottom: 16, fontFamily: "'Lora', serif", fontSize: 11, color: "#1B6B3A" }}>📍 {coord.lat.toFixed(5)}, {coord.lng.toFixed(5)}</div>
      <form onSubmit={handleSubmit}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
          <div style={{ gridColumn: "1 / -1" }}><input type="text" value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome do Parque *" style={inputStyle} required /></div>
          <div><select value={tipo} onChange={e => setTipo(e.target.value)} style={inputStyle}><option value="publico">🌳 Público</option><option value="privado_gratis">🍽️ Privado Grátis</option><option value="pago">🎠 Pago</option></select></div>
          <div><input type="text" value={bairro} onChange={e => setBairro(e.target.value)} placeholder="Bairro *" style={inputStyle} required /></div>
          <div style={{ gridColumn: "1 / -1" }}><textarea value={descricao} onChange={e => setDescricao(e.target.value)} placeholder="Descrição *" style={{ ...inputStyle, minHeight: 60 }} required /></div>
          <div><input type="text" value={faixaEtaria} onChange={e => setFaixaEtaria(e.target.value)} placeholder="Faixa Etária" style={inputStyle} /></div>
          <div><input type="text" value={valor} onChange={e => setValor(e.target.value)} placeholder="Valor" style={inputStyle} /></div>
          <div><select value={conservacao} onChange={e => setConservacao(e.target.value)} style={inputStyle}><option value="ótimo">✨ Ótimo</option><option value="bom">👍 Bom</option><option value="regular">⚠️ Regular</option><option value="ruim">🔴 Ruim</option></select></div>
          <div><select value={banheiro ? "sim" : "nao"} onChange={e => setBanheiro(e.target.value === "sim")} style={inputStyle}><option value="sim">🚻 Com banheiro</option><option value="nao">🚫 Sem banheiro</option></select></div>
          <div style={{ gridColumn: "1 / -1" }}><input type="text" value={tagsStr} onChange={e => setTagsStr(e.target.value)} placeholder="Tags: Playground, Sombra, Lago" style={inputStyle} /></div>
        </div>
        <button type="submit" disabled={salvando} style={{ width: "100%", background: "linear-gradient(135deg, #2D6A4F, #1B4332)", color: "#FFF", border: "none", borderRadius: 12, padding: "14px", fontFamily: "'Cinzel Decorative', cursive", fontSize: 14, fontWeight: 700, cursor: salvando ? "not-allowed" : "pointer", opacity: salvando ? 0.6 : 1 }}>
          {salvando ? "Salvando..." : "✅ Salvar Parque"}
        </button>
      </form>
    </div>
  );
};

// =====================================================================
// AGENDA DE EVENTOS
// =====================================================================
const EVENTO_CATEGORIAS = {
  teatro:    { label: "Teatro",    emoji: "🎭", cor: "#6B21A8", corClaro: "#F3E8FF" },
  oficina:   { label: "Oficina",   emoji: "🎨", cor: "#0369A1", corClaro: "#E0F2FE" },
  festival:  { label: "Festival",  emoji: "🎪", cor: "#B45309", corClaro: "#FEF3C7" },
  esporte:   { label: "Esporte",   emoji: "⚽", cor: "#15803D", corClaro: "#DCFCE7" },
  cultura:   { label: "Cultura",   emoji: "🏛️", cor: "#B91C1C", corClaro: "#FEE2E2" },
  natureza:  { label: "Natureza",  emoji: "🌿", cor: "#166534", corClaro: "#D1FAE5" },
  outro:     { label: "Outro",     emoji: "✨", cor: "#5C3A1E", corClaro: "#FEF9F0" },
};

const ORGANIZADORES = ["Prefeitura", "SESC", "REME", "SEMED", "Secretaria de Turismo", "Outro"];

const formatarData = (dataStr) => {
  const [ano, mes, dia] = dataStr.split("-");
  const meses = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
  return `${dia} ${meses[parseInt(mes) - 1]} ${ano}`;
};

const diasParaEvento = (dataStr) => {
  const hoje = new Date(); hoje.setHours(0,0,0,0);
  const ev = new Date(dataStr + "T00:00:00");
  const diff = Math.ceil((ev - hoje) / (1000*60*60*24));
  if (diff < 0) return "Encerrado";
  if (diff === 0) return "Hoje!";
  if (diff === 1) return "Amanhã!";
  return `Em ${diff} dias`;
};

const EventoCard = ({ evento, onClick }) => {
  const cat = EVENTO_CATEGORIAS[evento.categoria] || EVENTO_CATEGORIAS.outro;
  const prazo = diasParaEvento(evento.data);
  const encerrado = prazo === "Encerrado";
  const urgente = prazo === "Hoje!" || prazo === "Amanhã!";

  return (
    <div onClick={() => !encerrado && onClick(evento)} style={{
      background: evento.destaque ? "linear-gradient(135deg, #FFFDF0, #FFF8DC)" : encerrado ? "#F5F5F5" : "linear-gradient(135deg, #FEFAE8, #F5E9C8)",
      border: evento.destaque ? "2.5px solid #FFD700" : encerrado ? "1.5px solid #ddd" : `2px solid ${cat.cor}33`,
      borderRadius: 16, padding: "14px 16px", marginBottom: 12, cursor: encerrado ? "default" : "pointer", opacity: encerrado ? 0.6 : 1,
      boxShadow: evento.destaque ? "3px 4px 16px #FFD70044" : "3px 4px 12px #8B5E3C11", transition: "transform 0.15s", position: "relative", overflow: "hidden",
    }} onMouseEnter={e => { if (!encerrado) e.currentTarget.style.transform = "translateY(-2px)"; }} onMouseLeave={e => { e.currentTarget.style.transform = ""; }}>
      {evento.destaque && <div style={{ marginBottom: 6 }}><BadgeDestaque /></div>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <div style={{ flex: 1, paddingRight: 8 }}>
          <div style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 13, fontWeight: 700, color: "#3B1F07", lineHeight: 1.3 }}>{cat.emoji} {evento.titulo}</div>
          <div style={{ fontFamily: "'Lora', serif", fontSize: 11, color: "#8B6914", marginTop: 3 }}>🏛️ {evento.organizador} · 📍 {evento.bairro}</div>
        </div>
        <span style={{ background: cat.corClaro, color: cat.cor, border: `1px solid ${cat.cor}44`, borderRadius: 20, padding: "2px 10px", fontSize: 10, fontWeight: 700, fontFamily: "'Cinzel', serif", whiteSpace: "nowrap" }}>{cat.label}</span>
      </div>
      <p style={{ fontFamily: "'Lora', serif", fontSize: 11.5, color: "#5C3A1E", margin: "0 0 10px", lineHeight: 1.6 }}>{evento.descricao}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        <span style={{ fontSize: 11, background: "#F0D9A8", color: "#5C3A1E", borderRadius: 20, padding: "2px 9px" }}>📅 {formatarData(evento.data)}</span>
        <span style={{ fontSize: 11, background: "#F0D9A8", color: "#5C3A1E", borderRadius: 20, padding: "2px 9px" }}>🕐 {evento.horaInicio}{evento.horaFim ? ` – ${evento.horaFim}` : ""}</span>
        <span style={{ fontSize: 11, background: "#F0D9A8", color: evento.valor === "Gratuito" ? "#1B6B3A" : "#5C3A1E", borderRadius: 20, padding: "2px 9px", fontWeight: 700 }}>💰 {evento.valor}</span>
        <span style={{ fontSize: 11, background: "#F0D9A8", color: "#5C3A1E", borderRadius: 20, padding: "2px 9px" }}>👶 {evento.faixaEtaria}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 11, fontWeight: 700, fontFamily: "'Cinzel', serif", color: encerrado ? "#999" : urgente ? "#DC2626" : "#2D6A4F", background: encerrado ? "#eee" : urgente ? "#FEE2E2" : "#D8F3DC", borderRadius: 20, padding: "2px 10px" }}>
          {encerrado ? "⛔ Encerrado" : urgente ? `🔥 ${prazo}` : `⏳ ${prazo}`}
        </span>
        <span style={{ fontFamily: "'Lora', serif", fontSize: 10, color: "#9C7A52" }}>📍 {evento.local}</span>
      </div>
    </div>
  );
};

const ModalEvento = ({ evento, onClose, onToggleDestaque }) => {
  if (!evento) return null;
  const cat = EVENTO_CATEGORIAS[evento.categoria] || EVENTO_CATEGORIAS.outro;
  return (
    <div style={{ position: "fixed", inset: 0, background: "#3B1F07AA", backdropFilter: "blur(4px)", zIndex: 1100, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={onClose}>
      <div style={{ background: "linear-gradient(180deg, #FEFAE8, #F5E9C8)", borderRadius: "24px 24px 0 0", padding: "24px 20px 36px", maxWidth: 480, width: "100%", maxHeight: "80vh", overflowY: "auto", border: `3px solid ${cat.cor}55`, borderBottom: "none", boxShadow: "0 -8px 40px #3B1F0744", position: "relative" }} onClick={e => e.stopPropagation()}>
        <div style={{ position: "absolute", top: 10, left: "50%", transform: "translateX(-50%)", width: 48, height: 5, borderRadius: 3, background: cat.cor + "88" }} />
        <div style={{ marginTop: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
            <div style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 15, fontWeight: 700, color: "#3B1F07", flex: 1, paddingRight: 8, lineHeight: 1.4 }}>{cat.emoji} {evento.titulo}</div>
            <button onClick={onClose} style={{ background: "#8B5E3C22", border: "none", borderRadius: "50%", width: 30, height: 30, cursor: "pointer", fontSize: 14, color: "#5C3A1E" }}>✕</button>
          </div>
          <div style={{ fontFamily: "'Lora', serif", fontSize: 11, color: "#8B6914", marginBottom: 12 }}>🏛️ {evento.organizador} · 📍 {evento.bairro}</div>
          {evento.destaque && <div style={{ marginBottom: 10 }}><BadgeDestaque /></div>}
          <p style={{ fontFamily: "'Lora', serif", fontSize: 13, color: "#5C3A1E", margin: "0 0 16px", lineHeight: 1.75 }}>{evento.descricao}</p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
            {[
              { emoji: "📅", label: "Data", valor: formatarData(evento.data) },
              { emoji: "🕐", label: "Horário", valor: `${evento.horaInicio}${evento.horaFim ? ` – ${evento.horaFim}` : ""}` },
              { emoji: "📍", label: "Local", valor: evento.local },
              { emoji: "💰", label: "Valor", valor: evento.valor },
              { emoji: "👶", label: "Faixa etária", valor: evento.faixaEtaria },
              { emoji: "🏛️", label: "Organização", valor: evento.organizador },
            ].map(item => (
              <div key={item.label} style={{ background: "#F0D9A866", borderRadius: 12, padding: "10px 12px", border: "1px solid #C9A96844" }}>
                <div style={{ fontSize: 16, marginBottom: 3 }}>{item.emoji}</div>
                <div style={{ fontFamily: "'Lora', serif", fontSize: 10, color: "#9C7A52", marginBottom: 2 }}>{item.label}</div>
                <div style={{ fontFamily: "'Cinzel', serif", fontSize: 11, color: "#3B1F07", fontWeight: 700 }}>{item.valor}</div>
              </div>
            ))}
          </div>
          {onToggleDestaque && (
            <div style={{ marginBottom: 12 }}>
              <button onClick={() => onToggleDestaque(evento.id, !evento.destaque)} style={{ width: "100%", background: evento.destaque ? "linear-gradient(135deg, #FFD700, #FFA500)" : "linear-gradient(135deg, #F0D9A8, #E8C87A)", color: "#3B1F07", border: evento.destaque ? "2px solid #FFA500" : "2px dashed #C9A968", borderRadius: 12, padding: "10px", fontFamily: "'Cinzel', serif", fontSize: 12, fontWeight: 700, cursor: "pointer", boxShadow: evento.destaque ? "0 3px 12px #FFD70066" : "none" }}>
                {evento.destaque ? "⭐ Destaque ATIVO — Remover" : "☆ Ativar como Destaque"}
              </button>
              <div style={{ fontFamily: "'Lora', serif", fontSize: 9, color: "#9C7A52", textAlign: "center", marginTop: 4, fontStyle: "italic" }}>🔒 Visível apenas para administradores</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const FormAdicionarEvento = ({ onSalvar, onCancelar }) => {
  const [titulo, setTitulo] = useState(""); const [categoria, setCategoria] = useState("festival");
  const [organizador, setOrganizador] = useState("Prefeitura"); const [descricao, setDescricao] = useState("");
  const [local, setLocal] = useState(""); const [bairro, setBairro] = useState("");
  const [data, setData] = useState(""); const [horaInicio, setHoraInicio] = useState("");
  const [horaFim, setHoraFim] = useState(""); const [valor, setValor] = useState("Gratuito");
  const [faixaEtaria, setFaixaEtaria] = useState(""); const [salvando, setSalvando] = useState(false);

  const inputStyle = { width: "100%", padding: "10px 12px", borderRadius: 10, border: "2px solid #C9A968", fontFamily: "'Lora', serif", fontSize: 13, background: "#FFF", boxSizing: "border-box" };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!titulo || !local || !data) { alert("Preencha título, local e data!"); return; }
    setSalvando(true);
    await onSalvar({ titulo, categoria, organizador, descricao, local, bairro, data, horaInicio, horaFim, valor, faixaEtaria, destaque: false });
    setSalvando(false);
  };

  return (
    <div style={{ background: "linear-gradient(135deg, #FEFAE8 60%, #F5E9C8)", borderRadius: 16, padding: 20, border: "2px solid #8B5E3C44", marginTop: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h3 style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 15, color: "#3B1F07", margin: 0 }}>📅 Novo Evento</h3>
        <button onClick={onCancelar} style={{ background: "#8B5E3C22", border: "none", borderRadius: "50%", width: 30, height: 30, cursor: "pointer", fontSize: 14, color: "#5C3A1E" }}>✕</button>
      </div>
      <form onSubmit={handleSubmit}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div style={{ gridColumn: "1/-1" }}><input type="text" value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Título do evento *" style={inputStyle} required /></div>
          <div><select value={categoria} onChange={e => setCategoria(e.target.value)} style={inputStyle}>{Object.entries(EVENTO_CATEGORIAS).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}</select></div>
          <div><select value={organizador} onChange={e => setOrganizador(e.target.value)} style={inputStyle}>{ORGANIZADORES.map(o => <option key={o} value={o}>{o}</option>)}</select></div>
          <div style={{ gridColumn: "1/-1" }}><textarea value={descricao} onChange={e => setDescricao(e.target.value)} placeholder="Descrição do evento" style={{ ...inputStyle, minHeight: 60 }} /></div>
          <div style={{ gridColumn: "1/-1" }}><input type="text" value={local} onChange={e => setLocal(e.target.value)} placeholder="Local *" style={inputStyle} required /></div>
          <div><input type="text" value={bairro} onChange={e => setBairro(e.target.value)} placeholder="Bairro" style={inputStyle} /></div>
          <div><input type="date" value={data} onChange={e => setData(e.target.value)} style={inputStyle} required /></div>
          <div><input type="time" value={horaInicio} onChange={e => setHoraInicio(e.target.value)} placeholder="Início" style={inputStyle} /></div>
          <div><input type="time" value={horaFim} onChange={e => setHoraFim(e.target.value)} placeholder="Fim" style={inputStyle} /></div>
          <div><input type="text" value={valor} onChange={e => setValor(e.target.value)} placeholder="Valor" style={inputStyle} /></div>
          <div><input type="text" value={faixaEtaria} onChange={e => setFaixaEtaria(e.target.value)} placeholder="Faixa etária" style={inputStyle} /></div>
        </div>
        <button type="submit" disabled={salvando} style={{ width: "100%", marginTop: 14, background: "linear-gradient(135deg, #6B21A8, #4C1D95)", color: "#FFF", border: "none", borderRadius: 12, padding: "14px", fontFamily: "'Cinzel Decorative', cursive", fontSize: 13, fontWeight: 700, cursor: salvando ? "not-allowed" : "pointer", opacity: salvando ? 0.6 : 1 }}>
          {salvando ? "Salvando..." : "✅ Publicar Evento"}
        </button>
      </form>
    </div>
  );
};

const AgendaTab = ({ isAdmin, eventos, setEventos }) => {
  const [eventoSelecionado, setEventoSelecionado] = useState(null);
  const [filtroCategoria, setFiltroCategoria] = useState("todos");
  const [filtroOrg, setFiltroOrg] = useState("todos");
  const [mostrarForm, setMostrarForm] = useState(false);
  const [mostrarEncerrados, setMostrarEncerrados] = useState(false);

  const eventosFiltrados = useMemo(() => {
    return eventos
      .filter(e => {
        if (filtroCategoria !== "todos" && e.categoria !== filtroCategoria) return false;
        if (filtroOrg !== "todos" && e.organizador !== filtroOrg) return false;
        if (!mostrarEncerrados && diasParaEvento(e.data) === "Encerrado") return false;
        return true;
      })
      .sort((a, b) => {
        if (a.destaque && !b.destaque) return -1;
        if (!a.destaque && b.destaque) return 1;
        return new Date(a.data) - new Date(b.data);
      });
  }, [eventos, filtroCategoria, filtroOrg, mostrarEncerrados]);

  const handleSalvarEvento = async (dados) => {
    const novoEvento = { ...dados, id: `evt-${Date.now()}` };
    setEventos(prev => [novoEvento, ...prev]);
    setMostrarForm(false);
  };

  const handleToggleDestaque = (id, novoStatus) => {
    setEventos(prev => prev.map(e => e.id === id ? { ...e, destaque: novoStatus } : e));
    if (eventoSelecionado?.id === id) setEventoSelecionado(prev => ({ ...prev, destaque: novoStatus }));
  };

  const encerrados = eventos.filter(e => diasParaEvento(e.data) === "Encerrado").length;
  const proximos = eventos.filter(e => diasParaEvento(e.data) !== "Encerrado").length;

  return (
    <div>
      <div style={{ background: "linear-gradient(135deg, #4C1D95, #6B21A8)", borderRadius: 16, padding: 20, marginBottom: 20, color: "#FFF", textAlign: "center" }}>
        <div style={{ fontSize: 32, marginBottom: 6 }}>📅</div>
        <h2 style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 18, margin: "0 0 6px" }}>Agenda Infantil CG</h2>
        <p style={{ fontFamily: "'Lora', serif", fontSize: 12, margin: "0 0 14px", opacity: 0.9 }}>Eventos, shows e atividades para crianças em Campo Grande</p>
        <div style={{ display: "flex", justifyContent: "center", gap: 20 }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 22, fontWeight: 700 }}>{proximos}</div>
            <div style={{ fontFamily: "'Lora', serif", fontSize: 9, opacity: 0.8 }}>PRÓXIMOS</div>
          </div>
          <div style={{ width: 1, background: "#ffffff33" }} />
          <div style={{ textAlign: "center" }}>
            <div style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 22, fontWeight: 700 }}>{Object.keys(EVENTO_CATEGORIAS).length}</div>
            <div style={{ fontFamily: "'Lora', serif", fontSize: 9, opacity: 0.8 }}>CATEGORIAS</div>
          </div>
        </div>
      </div>

      <div style={{ overflowX: "auto", paddingBottom: 4, marginBottom: 10 }}>
        <div style={{ display: "flex", gap: 8, minWidth: "max-content" }}>
          <button onClick={() => setFiltroCategoria("todos")} style={{ background: filtroCategoria === "todos" ? "#4C1D95" : "#FFF", color: filtroCategoria === "todos" ? "#FFF" : "#4C1D95", border: "2px solid #4C1D95", borderRadius: 20, padding: "6px 14px", fontFamily: "'Cinzel', serif", fontSize: 10, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>🗓️ Todos</button>
          {Object.entries(EVENTO_CATEGORIAS).map(([k, v]) => (
            <button key={k} onClick={() => setFiltroCategoria(k)} style={{ background: filtroCategoria === k ? v.cor : "#FFF", color: filtroCategoria === k ? "#FFF" : v.cor, border: `2px solid ${v.cor}`, borderRadius: 20, padding: "6px 14px", fontFamily: "'Cinzel', serif", fontSize: 10, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
              {v.emoji} {v.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 14, alignItems: "center" }}>
        <select value={filtroOrg} onChange={e => setFiltroOrg(e.target.value)} style={{ flex: 1, padding: "8px 12px", borderRadius: 10, border: "2px solid #C9A968", fontFamily: "'Lora', serif", fontSize: 12, background: "#FFF" }}>
          <option value="todos">🏛️ Todos os organizadores</option>
          {ORGANIZADORES.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
        {encerrados > 0 && (
          <button onClick={() => setMostrarEncerrados(!mostrarEncerrados)} style={{ background: mostrarEncerrados ? "#5C3A1E" : "#FFF", color: mostrarEncerrados ? "#FFF" : "#5C3A1E", border: "2px solid #5C3A1E", borderRadius: 10, padding: "8px 12px", fontFamily: "'Cinzel', serif", fontSize: 10, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
            {mostrarEncerrados ? "Ocultar encerrados" : `Ver encerrados (${encerrados})`}
          </button>
        )}
      </div>

      {isAdmin && (
        <button onClick={() => setMostrarForm(!mostrarForm)} style={{ width: "100%", background: mostrarForm ? "#DC2626" : "linear-gradient(135deg, #4C1D95, #6B21A8)", color: "#FFF", border: "none", borderRadius: 12, padding: "12px", fontFamily: "'Cinzel Decorative', cursive", fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 14 }}>
          {mostrarForm ? "✕ Cancelar" : "➕ Publicar Novo Evento"}
        </button>
      )}

      {mostrarForm && isAdmin && <FormAdicionarEvento onSalvar={handleSalvarEvento} onCancelar={() => setMostrarForm(false)} />}

      <SlotAnuncio />

      {eventosFiltrados.length > 0
        ? eventosFiltrados.map(e => <EventoCard key={e.id} evento={e} onClick={setEventoSelecionado} />)
        : <div style={{ textAlign: "center", padding: "40px 20px", fontFamily: "'Lora', serif", fontSize: 14, color: "#9C7A52", fontStyle: "italic" }}>
            <div style={{ fontSize: 40, marginBottom: 10 }}>📅</div>
            Nenhum evento encontrado para este filtro.
          </div>
      }

      {eventoSelecionado && <ModalEvento evento={eventoSelecionado} onClose={() => setEventoSelecionado(null)} onToggleDestaque={isAdmin ? handleToggleDestaque : null} />}
    </div>
  );
};

// =====================================================================
// APP PRINCIPAL
// =====================================================================
function AppContent() {
  const { user, logout } = useAuth();
  const [aba, setAba] = useState("mapa");
  const [filtro, setFiltro] = useState("todos");
  const [parqueSelecionado, setParqueSelecionado] = useState(null);
  const [busca, setBusca] = useState("");

  const [parques, setParques] = useState(() => storage.get(STORAGE_KEYS.parques, PARQUES_SEED));
  const [eventos, setEventos] = useState(() => storage.get(STORAGE_KEYS.eventos, EVENTOS_SEED));
  const [avaliacoesPorParque, setAvaliacoesPorParque] = useState(() => storage.get(STORAGE_KEYS.avaliacoes, {}));
  const [favoritos, setFavoritos] = useState(() => storage.get(STORAGE_KEYS.favoritos, []));
  const [intencoes, setIntencoes] = useState(() => storage.get(STORAGE_KEYS.intencoes, []));
  const [usuarioNome, setUsuarioNome] = useState(() => storage.get(STORAGE_KEYS.usuario, ""));

  const [modoAdicionar, setModoAdicionar] = useState(false);
  const [novaCoord, setNovaCoord] = useState(null);
  const [flyToParque, setFlyToParque] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [filtrosAvancados, setFiltrosAvancados] = useState({ conservacao: "", valor: "", faixaEtaria: "", banheiro: false });
  const [mostrarFiltrosAv, setMostrarFiltrosAv] = useState(false);

  // Persistência automática
  useEffect(() => storage.set(STORAGE_KEYS.parques, parques), [parques]);
  useEffect(() => storage.set(STORAGE_KEYS.eventos, eventos), [eventos]);
  useEffect(() => storage.set(STORAGE_KEYS.avaliacoes, avaliacoesPorParque), [avaliacoesPorParque]);
  useEffect(() => storage.set(STORAGE_KEYS.favoritos, favoritos), [favoritos]);
  useEffect(() => storage.set(STORAGE_KEYS.intencoes, intencoes), [intencoes]);
  useEffect(() => storage.set(STORAGE_KEYS.usuario, usuarioNome), [usuarioNome]);

  const isAdmin = user && user.role === "admin";

  const handleSelectParque = (parque) => setParqueSelecionado(parque);

  const handleAvaliar = async (parqueId, nota, comentario, sugestao) => {
    const novaAv = { id: `av-${Date.now()}`, parqueId, usuarioNome, nota, comentario: comentario || null, sugestao: sugestao || null, timestamp: new Date().toISOString() };
    const avsAtuais = avaliacoesPorParque[parqueId] || [];
    const novasAvs = [novaAv, ...avsAtuais];
    const novoMap = { ...avaliacoesPorParque, [parqueId]: novasAvs };
    setAvaliacoesPorParque(novoMap);

    // Recalcula nota média
    const soma = novasAvs.reduce((acc, a) => acc + a.nota, 0);
    const media = soma / novasAvs.length;
    setParques(prev => prev.map(p => p.id === parqueId ? { ...p, nota: Number(media.toFixed(1)), avaliacoes: novasAvs.length } : p));
    setParqueSelecionado(prev => prev && prev.id === parqueId ? { ...prev, nota: Number(media.toFixed(1)), avaliacoes: novasAvs.length } : prev);
  };

  const handleToggleFav = () => {
    if (!usuarioNome) { alert("Insira seu nome no topo!"); return; }
    const id = parqueSelecionado.id;
    setFavoritos(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleToggleInt = () => {
    if (!usuarioNome) { alert("Insira seu nome no topo!"); return; }
    const id = parqueSelecionado.id;
    setIntencoes(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleToggleDestaque = (parqueId, novoStatus) => {
    setParques(prev => prev.map(p => p.id === parqueId ? { ...p, destaque: novoStatus } : p));
    setParqueSelecionado(prev => prev && prev.id === parqueId ? { ...prev, destaque: novoStatus } : prev);
  };

  const handleSalvarParque = async (dados) => {
    const novo = { ...dados, id: `p-${Date.now()}`, nota: 0, avaliacoes: 0, fotos: [], destaque: false };
    setParques(prev => [novo, ...prev]);
    setModoAdicionar(false);
    setNovaCoord(null);
    alert("Parque adicionado! 🎉");
  };

  const handleFotoUploaded = (parqueId, dataUrl) => {
    setParques(prev => prev.map(p => p.id === parqueId ? { ...p, fotos: [...(p.fotos || []), dataUrl] } : p));
    setParqueSelecionado(prev => prev && prev.id === parqueId ? { ...prev, fotos: [...(prev.fotos || []), dataUrl] } : prev);
  };

  const parquesFiltrados = useMemo(() => {
    return parques.filter(p => {
      if (filtro !== "todos" && p.tipo !== filtro) return false;
      if (busca && !p.nome.toLowerCase().includes(busca.toLowerCase()) && !p.bairro.toLowerCase().includes(busca.toLowerCase())) return false;
      if (filtrosAvancados.conservacao && p.conservacao !== filtrosAvancados.conservacao) return false;
      if (filtrosAvancados.banheiro && !p.banheiro) return false;
      if (filtrosAvancados.valor) {
        if (filtrosAvancados.valor === "gratuito" && p.valor !== "Gratuito") return false;
        if (filtrosAvancados.valor === "gratis_consumacao" && !p.valor.toLowerCase().includes("consumação") && !p.valor.toLowerCase().includes("grátis com")) return false;
        if (filtrosAvancados.valor === "pago" && (p.valor === "Gratuito" || p.valor.toLowerCase().includes("consumação"))) return false;
      }
      return true;
    }).sort((a, b) => {
      if (a.destaque && !b.destaque) return -1;
      if (!a.destaque && b.destaque) return 1;
      return 0;
    });
  }, [parques, filtro, busca, filtrosAvancados]);

  const ranking = useMemo(() => {
    return [...parques].sort((a, b) => b.nota - a.nota || b.avaliacoes - a.avaliacoes).slice(0, 10);
  }, [parques]);

  const avaliacoesDoSelecionado = parqueSelecionado ? (avaliacoesPorParque[parqueSelecionado.id] || []) : [];

  return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(135deg, #F9EBC8 0%, #E8D5A3 100%)", padding: "0 0 80px" }}>
      {/* Header */}
      <div style={{ background: "linear-gradient(135deg, #8B5E3C, #5C3A1E)", padding: "20px 16px", boxShadow: "0 8px 24px #8B5E3C44" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
          <div style={{ textAlign: "center", flex: 1 }}>
            <div style={{ fontSize: 32, marginBottom: 4 }}>🎠</div>
            <h1 style={{ fontFamily: "'Cinzel Decorative', cursive", fontSize: 22, margin: 0, color: "#FFF" }}>Rota dos Parquinhos</h1>
            <p style={{ fontFamily: "'Lora', serif", fontSize: 12, margin: 0, color: "#F4E4C1", opacity: 0.9 }}>Parques Infantis de Campo Grande, MS</p>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
            {user ? (
              <>
                <span style={{ fontFamily: "'Cinzel', serif", fontSize: 11, color: "#F4E4C1" }}>{user.name} {isAdmin && <Badge cor="#FFD700" corClaro="#FFF8DC">Admin</Badge>}</span>
                <button onClick={logout} style={{ background: "transparent", border: "1px solid #F4E4C1", borderRadius: 8, padding: "4px 10px", color: "#F4E4C1", fontFamily: "'Lora', serif", fontSize: 10, cursor: "pointer" }}>Sair</button>
              </>
            ) : (
              <button onClick={() => setShowAuth(true)} style={{ background: "#F4E4C1", border: "none", borderRadius: 8, padding: "6px 14px", color: "#3B1F07", fontFamily: "'Cinzel', serif", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>🔐 Entrar</button>
            )}
          </div>
        </div>
        <div style={{ marginBottom: 12 }}>
          <input type="text" placeholder="👤 Seu nome (para avaliar e favoritar)" value={usuarioNome} onChange={e => setUsuarioNome(e.target.value)} style={{ width: "100%", padding: "10px 14px", borderRadius: 10, border: "2px solid #F4E4C1", fontFamily: "'Lora', serif", fontSize: 13, background: "#FFF", color: "#3B1F07", boxSizing: "border-box" }} />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {[{ key: "mapa", label: "🗺️ Mapa" }, { key: "lista", label: "📋 Lista" }, { key: "ranking", label: "🏆 Ranking" }, { key: "agenda", label: "📅 Agenda" }].map(tab => (
            <button key={tab.key} onClick={() => { setAba(tab.key); setModoAdicionar(false); setNovaCoord(null); }} style={{ flex: 1, background: aba === tab.key ? "#F4E4C1" : "transparent", color: aba === tab.key ? "#3B1F07" : "#F4E4C1", border: `2px solid ${aba === tab.key ? "#F4E4C1" : "transparent"}`, borderRadius: 10, padding: "10px", fontFamily: "'Cinzel', serif", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ padding: "20px 16px" }}>
        {(aba === "mapa" || aba === "lista") && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <input type="text" placeholder="🔍 Buscar parque ou bairro..." value={busca} onChange={e => setBusca(e.target.value)} style={{ flex: 1, padding: "12px 16px", borderRadius: 12, border: "2px solid #C9A968", fontFamily: "'Lora', serif", fontSize: 14, background: "#FFF" }} />
              <button onClick={() => setMostrarFiltrosAv(!mostrarFiltrosAv)} style={{ background: mostrarFiltrosAv ? "#8B5E3C" : "#FFF", color: mostrarFiltrosAv ? "#FFF" : "#8B5E3C", border: "2px solid #8B5E3C", borderRadius: 12, padding: "12px 14px", fontFamily: "'Cinzel', serif", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                🔧 Filtros
              </button>
              {aba === "mapa" && isAdmin && (
                <button onClick={() => { setModoAdicionar(!modoAdicionar); if (modoAdicionar) setNovaCoord(null); }} style={{ background: modoAdicionar ? "#DC2626" : "#2D6A4F", color: "#FFF", border: "none", borderRadius: 12, padding: "12px 16px", fontFamily: "'Cinzel', serif", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                  {modoAdicionar ? "✕ Cancelar" : "➕ Adicionar"}
                </button>
              )}
            </div>
            <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
              <button onClick={() => setFiltro("todos")} style={{ background: filtro === "todos" ? "#5C3A1E" : "#FFF", color: filtro === "todos" ? "#FFF" : "#5C3A1E", border: "2px solid #5C3A1E", borderRadius: 20, padding: "8px 16px", fontFamily: "'Cinzel', serif", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>🗺️ Todos</button>
              {Object.entries(TIPO_CONFIG).map(([key, conf]) => (
                <button key={key} onClick={() => setFiltro(key)} style={{ background: filtro === key ? conf.cor : "#FFF", color: filtro === key ? "#FFF" : conf.cor, border: `2px solid ${conf.cor}`, borderRadius: 20, padding: "8px 16px", fontFamily: "'Cinzel', serif", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>{conf.icone} {conf.label}</button>
              ))}
            </div>
            <FiltrosAvancados filtros={filtrosAvancados} setFiltros={setFiltrosAvancados} visivel={mostrarFiltrosAv} setVisivel={setMostrarFiltrosAv} />
            {modoAdicionar && <div style={{ background: "#FFF3CD", borderRadius: 12, padding: "10px 14px", marginTop: 12, fontFamily: "'Lora', serif", fontSize: 12, color: "#7B4F00", border: "2px solid #7B4F00" }}>📍 <strong>Modo Adicionar:</strong> Clique no mapa para escolher a localização!</div>}
          </div>
        )}

        {aba === "mapa" && (
          <div>
            <MapaLeaflet parques={parquesFiltrados} filtro={filtro} onSelect={handleSelectParque} modoAdicionar={modoAdicionar} novaCoord={novaCoord} onMapClick={latlng => { if (modoAdicionar) setNovaCoord(latlng); }} flyTo={flyToParque} />
            {novaCoord && modoAdicionar && <div style={{ marginTop: 16 }}><FormAdicionarParque coord={novaCoord} onSalvar={handleSalvarParque} onCancelar={() => { setNovaCoord(null); setModoAdicionar(false); }} /></div>}
          </div>
        )}

        {aba === "lista" && (
          parquesFiltrados.length > 0
            ? parquesFiltrados.map((p, idx) => (
                <div key={p.id}>
                  {idx === 3 && <SlotAnuncio />}
                  <ParqueCard parque={p} onClick={handleSelectParque} isFavorito={favoritos.includes(p.id)} isIntencao={intencoes.includes(p.id)} />
                </div>
              ))
            : <div style={{ textAlign: "center", padding: "60px 20px", fontFamily: "'Lora', serif", fontSize: 14, color: "#9C7A52" }}>🔍 Nenhum parque encontrado.</div>
        )}

        {aba === "ranking" && <RankingTab parques={ranking} onSelectParque={handleSelectParque} />}

        {aba === "agenda" && <AgendaTab isAdmin={isAdmin} eventos={eventos} setEventos={setEventos} />}
      </div>

      {parqueSelecionado && (
        <Modal
          parque={parqueSelecionado}
          onClose={() => setParqueSelecionado(null)}
          onAvaliar={handleAvaliar}
          avaliacoes={avaliacoesDoSelecionado}
          isFav={favoritos.includes(parqueSelecionado.id)}
          isInt={intencoes.includes(parqueSelecionado.id)}
          onToggleFav={handleToggleFav}
          onToggleInt={handleToggleInt}
          usuarioNome={usuarioNome}
          onVerMapa={p => { setAba("mapa"); setFlyToParque(p); }}
          onFotoUploaded={handleFotoUploaded}
          onToggleDestaque={isAdmin ? handleToggleDestaque : null}
        />
      )}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
