import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import './portal-publico.css';
import { apiClient } from './services/apiClient';
import { esEmailValido, filtrarAlEscribir, filtrarTelefono, limpiarMultilinea, limpiarTexto } from './utils/sanitize';
import { mensajeErrorHttp } from './utils/httpErrors';

const SOLUCIONES = [
  ['01','Refrigeración industrial','Diseño, ejecución y atención de sistemas de frío para conservación y almacenamiento.','❄'],
  ['02','Mantenimiento técnico','Diagnóstico, mantención preventiva y servicio especializado para instalaciones.','⚙'],
  ['03','Procesos agroindustriales','Proyectos de control de temperatura y soluciones para distintos procesos productivos.','◈'],
  ['04','Climatización','Instalación y asistencia para equipos de climatización en diferentes espacios.','≈'],
];
const TIPOS = ['Visita técnica','Mantención preventiva','Reparación de equipo','Proyecto de refrigeración','Climatización','Otro'];
function Marca(){return <Link className="fy-marca" to="/"><span className="fy-emblema" aria-hidden="true">❄</span><span><strong>FRÍO <i>&</i> AGROINDUSTRIA</strong><small>SOLUCIONES TÉCNICAS DESDE CHILLÁN</small></span></Link>}
function Arrow(){return <span aria-hidden="true">↗</span>}

export default function PortalPublico(){
  const location = useLocation();
  const [menu, setMenu] = useState(false);
  const [enviando,setEnviando] = useState(false);
  const [folio,setFolio] = useState(null);
  const [error,setError] = useState('');
  useEffect(()=>{
    document.title='Frío y Agroindustria | Refrigeración y servicio técnico';
    if(location.pathname==='/solicitar' || location.hash){
      const destino=location.pathname==='/solicitar'?'solicitar':decodeURIComponent(location.hash.slice(1));
      const frame=window.requestAnimationFrame(()=>document.getElementById(destino)?.scrollIntoView({behavior:'smooth'}));
      return ()=>window.cancelAnimationFrame(frame);
    }
    window.scrollTo(0,0);
  },[location.pathname,location.hash]);

  async function enviar(e){
    e.preventDefault();if(enviando)return;
    const data=new FormData(e.currentTarget);
    const campo=(k,max)=>limpiarTexto(data.get(k),max);
    const payload={
      nombre:campo('nombre',120),
      empresa:campo('empresa',150),
      email:campo('email',254).toLowerCase(),
      telefono:filtrarTelefono(data.get('telefono')),
      comuna:campo('comuna',100),
      tipo_servicio:campo('tipo_servicio',50),
      descripcion:limpiarMultilinea(data.get('descripcion'),2000),
      sitio_web:campo('sitio_web',200),
      acepta_contacto:data.get('acepta_contacto')==='on',
    };
    if(payload.nombre.length<3||payload.comuna.length<2||!TIPOS.includes(payload.tipo_servicio)){setError('Completa tu nombre, comuna y tipo de atención.');return;}
    if(!esEmailValido(payload.email)){setError('Ingresa un correo electrónico válido.');return;}
    if(payload.telefono.length<8){setError('El teléfono debe tener al menos 8 dígitos.');return;}
    if(payload.descripcion.length<15){setError('Describe lo que necesitas con al menos 15 caracteres.');return;}
    setEnviando(true);setError('');
    try{
      const {data:body}=await apiClient.post('obras/solicitudes/publicas/',payload);
      if(!body?.id)throw new Error('No se pudo confirmar el registro. Verifica antes de volver a enviar.');
      setFolio(body.id);
    }catch(err){setError(mensajeErrorHttp(err,'No fue posible registrar la solicitud. Revisa los datos.'));}
    finally{setEnviando(false);}
  }

  return <div className="fy-portal">
    <div className="fy-franja">REFRIGERACIÓN INDUSTRIAL · AGROINDUSTRIA · SERVICIO TÉCNICO <span>CHILLÁN, CHILE</span></div>
    <header className="fy-cabecera"><div className="fy-ancho fy-header-grid">
      <Marca/>
      <button type="button" className="fy-menu" onClick={()=>setMenu(v=>!v)} aria-expanded={menu}>{menu?'Cerrar':'Menú'} <span aria-hidden="true">☰</span></button>
      <nav className={`fy-navegacion ${menu?'fy-abierta':''}`} aria-label="Navegación" onClick={()=>setMenu(false)}>
        <a href="/#servicios">Servicios</a><a href="/#nosotros">Nosotros</a><a href="/#proceso">Cómo trabajamos</a><a href="/#contacto">Contacto</a>
        <Link className="fy-ingreso" to="/login">Acceso empleados</Link>
        <Link className="fy-pill fy-pill-nav" to="/solicitar">Solicitar servicio <Arrow/></Link>
      </nav>
    </div></header>

    <main>
      <section className="fy-hero"><div className="fy-ancho fy-hero-grid">
        <div className="fy-hero-texto"><span className="fy-etiqueta fy-etiqueta-clara"><span className="fy-luz"/> INGENIERÍA DE REFRIGERACIÓN</span><h1>El frío que tu empresa necesita.<br/><em>La confianza que tu operación merece.</em></h1><p>Soluciones para refrigeración industrial, procesos agroindustriales, mantenimiento y asistencia técnica. Desde Chillán, apoyamos proyectos que necesitan continuidad y precisión.</p><div className="fy-acciones"><Link className="fy-pill fy-pill-principal" to="/solicitar">Solicitar evaluación técnica <Arrow/></Link><a className="fy-pill fy-pill-secundario" href="/#servicios">Explorar servicios</a></div><div className="fy-hero-micro"><span/> Proyectos · Mantención · Servicio en terreno</div></div>
        <div className="fy-visual" aria-label="Ilustración de equipo de refrigeración industrial"><div className="fy-reticula"/><div className="fy-anillo fy-anillo-a"/><div className="fy-anillo fy-anillo-b"/><div className="fy-maquina"><div className="fy-maquina-cabecera"><b className="fy-encendido"/> UNIDAD DE REFRIGERACIÓN <span>FY / 01</span></div><div className="fy-ventiladores"><i/><i/></div><div className="fy-maquina-base">▰ ▰ ▰ ▰ ▰ ▰</div></div><div className="fy-metrica"><small>CONTROL TÉRMICO</small><strong>OPERACIÓN CONTINUA</strong><span>▂ ▄ ▆ ▅ ▇</span></div><div className="fy-anotacion">FRÍO INDUSTRIAL / SOLUCIONES REALES</div></div>
      </div></section>
      <div className="fy-banda"><div className="fy-ancho"><strong>EXPERIENCIA EN</strong><span>Agroindustria</span><span>Cárnica y pesquera</span><span>Lácteos</span><span>Climatización</span></div></div>
      <section className="fy-seccion fy-ancho" id="servicios"><div className="fy-titulo-fila"><div><span className="fy-etiqueta">01 / NUESTROS SERVICIOS</span><h2>Soluciones para cada<br/><em>necesidad de frío.</em></h2></div><p>Desde una visita de diagnóstico hasta un proyecto de ingeniería. Evaluamos las condiciones de tu instalación antes de recomendar un servicio.</p></div><div className="fy-servicios">{SOLUCIONES.map(([n,titulo,descripcion,icono])=><article key={n} className="fy-servicio"><div className="fy-servicio-encabezado"><span>{n} / 04</span><Arrow/></div><div className="fy-servicio-icono" aria-hidden="true">{icono}</div><h3>{titulo}</h3><p>{descripcion}</p><Link to="/solicitar">Solicitar atención <Arrow/></Link></article>)}</div></section>
      <section id="nosotros" className="fy-nosotros"><div className="fy-ancho fy-nosotros-grid"><div className="fy-cifra"><span className="fy-etiqueta fy-etiqueta-clara">02 / EXPERIENCIA</span><div>35<small>años</small></div><p>de trayectoria familiar, según la información publicada por la empresa</p><span className="fy-cifra-pie">CHILLÁN · REGIÓN DE ÑUBLE</span></div><div className="fy-nosotros-texto"><span className="fy-etiqueta fy-etiqueta-clara">ACERCA DE FYAG</span><h2>Experiencia que se transforma en soluciones.</h2><p>Frío y Agroindustria desarrolla proyectos, ofrece mantenciones y presta servicios técnicos para diversas áreas productivas. Combinamos evaluación y ejecución en terreno para encontrar respuestas adecuadas a cada instalación.</p><div className="fy-valores"><span><b>01</b> Soluciones según cada necesidad</span><span><b>02</b> Atención técnica especializada</span><span><b>03</b> Mantención y continuidad operacional</span></div></div></div></section>
      <section id="proceso" className="fy-seccion fy-ancho"><div className="fy-titulo-fila"><div><span className="fy-etiqueta">03 / ASÍ TRABAJAMOS</span><h2>Un proceso claro,<br/><em>de principio a fin.</em></h2></div><p>Te explicamos qué ocurre después de enviar una solicitud. El presupuesto se define según las necesidades y la evaluación.</p></div><div className="fy-pasos">{[
        ['01','Cuéntanos lo que ocurre','Completa el formulario con el equipo, lugar y necesidad.'],
        ['02','Evaluamos el caso','Revisamos los antecedentes y coordinamos una visita cuando corresponda.'],
        ['03','Propuesta y presupuesto','Definimos el alcance y la cotización, según el trabajo requerido.'],
        ['04','Realizamos el servicio','Con la propuesta aprobada, planificamos y registramos la obra.'],
      ].map(([n,t,d])=><div key={n}><strong>{n}</strong><span>↗</span><h3>{t}</h3><p>{d}</p></div>)}</div></section>
      <section id="solicitar" className="fy-contacto-form"><div className="fy-ancho fy-contacto-grid"><div className="fy-contacto-intro"><span className="fy-etiqueta">04 / SOLICITA ATENCIÓN</span><h2>Hablemos de lo<br/><em>que necesitas.</em></h2><p>¿Necesitas mantenimiento, una reparación o evaluar una instalación? Déjanos tus antecedentes para revisar tu solicitud.</p><div className="fy-ventaja"><b>✓</b><div><strong>Sin crear una cuenta</strong><small>Solo solicitamos datos para contactarte.</small></div></div><div className="fy-ventaja"><b>✓</b><div><strong>Presupuesto según evaluación</strong><small>El envío no confirma una visita ni establece un precio.</small></div></div><p className="fy-aclaracion">Prototipo académico de Proyecto Omega. Antes de recibir datos de clientes reales, la empresa debe autorizar su uso y revisar la información de privacidad.</p></div>
        <div className="fy-form-panel">{folio!==null?<div className="fy-ok" role="status"><b className="fy-ok-icono">✓</b><span className="fy-etiqueta">SOLICITUD RECIBIDA</span><h3>Registro confirmado</h3><p>El número de referencia es <strong>#{folio}</strong>. Guárdalo para una futura consulta. Esta confirmación no constituye una reserva.</p><button type="button" className="fy-pill fy-pill-oscuro" onClick={()=>setFolio(null)}>Crear otra solicitud <Arrow/></button></div>:
          <form onSubmit={enviar} className="fy-formulario"><div className="fy-form-header"><strong>Solicitud de servicio</strong><span>* Campos obligatorios</span></div><div className="fy-campos"><label>Nombre completo *<input name="nombre" autoComplete="name" minLength="3" maxLength="120" required placeholder="Ej. Ana Pérez"/></label><label>Empresa (opcional)<input name="empresa" maxLength="150" autoComplete="organization" placeholder="Nombre de la empresa"/></label><label>Correo electrónico *<input name="email" type="email" autoComplete="email" required maxLength="254" placeholder="nombre@empresa.cl"/></label><label>Teléfono *<input name="telefono" type="tel" autoComplete="tel" required minLength="8" maxLength="21" placeholder="+56912345678" onChange={filtrarAlEscribir(filtrarTelefono)}/></label><label>Comuna o ciudad *<input name="comuna" autoComplete="address-level2" required minLength="2" maxLength="100" placeholder="Ej. Chillán"/></label><label>Tipo de atención *<select name="tipo_servicio" defaultValue="" required><option value="" disabled>Selecciona una opción</option>{TIPOS.map(t=><option key={t}>{t}</option>)}</select></label><label className="fy-largo">¿Qué necesitas? *<textarea name="descripcion" rows="4" minLength="15" maxLength="2000" required placeholder="Describe el problema, equipo o proyecto y el lugar donde se requiere la atención."/></label></div><label className="fy-autorizacion"><input type="checkbox" name="acepta_contacto" required/> <span>Autorizo el uso de mis datos para responder a esta solicitud. *</span></label><label className="fy-cebo" aria-hidden="true">No rellenar<input name="sitio_web" tabIndex="-1" autoComplete="off"/></label>{error&&<p className="fy-error" role="alert">{error}</p>}<button type="submit" className="fy-pill fy-pill-oscuro fy-enviar" disabled={enviando}>{enviando?'Enviando...':'Enviar solicitud'} <Arrow/></button><small>La solicitud se registra en el sistema interno de FYAG.</small></form>}</div>
      </div></section>
      <section className="fy-contacto-final" id="contacto"><div className="fy-ancho"><div><span className="fy-etiqueta fy-etiqueta-clara">CONTACTO</span><h2>También puedes<br/>hablar con nosotros.</h2></div><div><a href="mailto:contacto@frioyagroindustria.cl">contacto@frioyagroindustria.cl <Arrow/></a><a href="tel:+56981369592">+56 9 8136 9592 <Arrow/></a><a href="tel:+56992869004">+56 9 9286 9004 <Arrow/></a></div></div></section>
    </main><footer className="fy-pie"><div className="fy-ancho fy-pie-grid"><div><Marca/><p>Refrigeración, agroindustria, climatización y servicio técnico desde Chillán.</p></div><div><a href="/#servicios">Servicios</a><a href="/#proceso">Proceso</a><a href="/#solicitar">Solicitar servicio</a></div><div><Link to="/login">Acceso trabajadores</Link><a href="https://frioyagroindustria.cl" target="_blank" rel="noreferrer">Web actual de la empresa</a></div></div><div className="fy-ancho fy-pie-bottom">Proyecto Omega · Prototipo académico, no es el sitio oficial publicado.</div></footer>
  </div>;
}
