import React, { useState } from 'react';
import { PageHeading, Tag, FormField } from './ui';
import './usuarios-simples.css';
import AuditoriaPanel from './components/admin/AuditoriaPanel';
import PermisosPanel from './components/admin/PermisosPanel';
import { usePermisos } from './hooks/usePermisos';
// OMEGA_USUARIOS_SIMPLIFICADOS
import { createUser, editUser } from './api';
import { esRutValido, filtrarAlEscribir, filtrarRut, limpiarTexto, normalizarRut } from './utils/sanitize';

export default function Users({ auth, users, roles, loading, error, refreshUsers, changeAuth, toast, expireSession }) {
  const [search,setSearch]=useState('');
  const [pestana,setPestana]=useState('usuarios');
  const { puede }=usePermisos();
  const pestanas=[['usuarios','Usuarios',true],['auditoria','Bitácora de auditoría',puede('auditoria.ver')],
    ['permisos','Permisos por acción',auth?.nombre_rol==='Administrador General']].filter(p=>p[2]);
  const [selected,setSelected]=useState(null);
  const [saving,setSaving]=useState(false);
  const [submitError,setSubmitError]=useState('');
  const allowedRoles=roles.filter(r=>auth?.nombre_rol==='Administrador General'||r.nombre_rol!=='Administrador General');
  const filtered=users.filter(u=>`${u.username} ${u.first_name} ${u.last_name} ${u.rut} ${u.nombre_rol}`.toLowerCase().includes(search.toLowerCase()));
  const create=selected?.type==='create';
  const editing=selected?.type==='edit';
  const item=editing?users.find(u=>String(u.id_usuario)===String(selected.id)):null;

  async function submit(e) {
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    const payload={
      first_name:limpiarTexto(form.get('first_name'),150),
      last_name:limpiarTexto(form.get('last_name'),150),
      email:limpiarTexto(form.get('email'),254),
      rol:Number(form.get('rol')),
      estado_activo:form.get('estado_activo')==='true'
    };
    if (create) {
      payload.username=limpiarTexto(form.get('username'),150);
      payload.rut=normalizarRut(form.get('rut'));
      if(!payload.username||!esRutValido(payload.rut)){setSubmitError('Ingresa un usuario y un RUT con formato 12345678-9.');return;}
    }
    const password=String(form.get('password')||'');
    if(password)payload.password=password;
    if(create&&!password){setSubmitError('Debes establecer una contraseña para crear el usuario.');return;}
    setSaving(true);setSubmitError('');
    try {
      if(create)await createUser(payload,auth,changeAuth);
      else await editUser(item.id_usuario,payload,auth,changeAuth);
      setSelected(null);
      toast(create?'Usuario creado correctamente.':'Usuario actualizado correctamente.');
      await refreshUsers();
    } catch (err) {
      setSubmitError(err.message);
      if(/sesión ha vencido/i.test(err.message))expireSession();
    } finally {setSaving(false);}
  }
  return <>
    <PageHeading title="Usuarios y permisos" description="Administra las cuentas y los accesos de tu equipo." actions={<>
      <button className="btn ghost" onClick={refreshUsers} disabled={loading}>↻ Actualizar</button>
      <button className="btn primary" onClick={()=>{setPestana('usuarios');setSelected({type:'create'});setSubmitError('')}} disabled={loading||!roles.length}>+ Crear usuario</button>
    </>}/>
    <div className="omega-compras-tabs" role="tablist" aria-label="Administración">
      {pestanas.map(([id,etiqueta])=><button key={id} type="button" role="tab" aria-selected={pestana===id} className={`btn ${pestana===id?'primary':'ghost'}`} onClick={()=>setPestana(id)}>{etiqueta}</button>)}
    </div>
    {pestana==='auditoria'&&<AuditoriaPanel usuarios={users}/>}
    {pestana==='permisos'&&<PermisosPanel/>}
    {pestana==='usuarios'&&<>
    {(create||editing)&&<section className="card omega-usuario-form" role="region" aria-label={create ? 'Crear usuario' : 'Editar usuario'}>
      <div className="page-heading"><h3>{create ? 'Crear usuario' : `Editar usuario · ${item?.username || ''}`}</h3><button type="button" className="btn ghost" disabled={saving} onClick={()=>setSelected(null)}>Cerrar</button></div>
      <form onSubmit={submit} key={create?'new':item?.id_usuario}>
        <div className="form-grid">
          <FormField label="Usuario"><input className="form-control" name="username" defaultValue={item?.username||''} disabled={editing} required maxLength={150}/></FormField>
          <FormField label="RUT"><input className="form-control" name="rut" onChange={filtrarAlEscribir(filtrarRut)} defaultValue={item?.rut||''} disabled={editing} required maxLength={12}/></FormField>
          <FormField label="Nombre"><input className="form-control" name="first_name" defaultValue={item?.first_name||''} maxLength={150}/></FormField>
          <FormField label="Apellido"><input className="form-control" name="last_name" defaultValue={item?.last_name||''} maxLength={150}/></FormField>
          <FormField label="Correo electrónico" full><input className="form-control" name="email" type="email" maxLength={254} defaultValue={item?.email||''}/></FormField>
          <FormField label="Rol"><select className="form-control" name="rol" required defaultValue={item?.rol||allowedRoles[0]?.id_rol||''}>{allowedRoles.map(r=><option key={r.id_rol} value={r.id_rol}>{r.nombre_rol}</option>)}</select></FormField>
          <FormField label="Estado"><select className="form-control" name="estado_activo" defaultValue={String(item?.estado_activo??true)}><option value="true">Activo</option><option value="false">Inactivo</option></select></FormField>
          <FormField label={create?'Contraseña inicial':'Nueva contraseña (opcional)'} full><input type="password" className="form-control" name="password" maxLength={128} autoComplete="new-password" required={create} minLength={8}/></FormField>
        </div>
        {submitError&&<div className="error-banner" role="alert">{submitError}</div>}
        <div className="modal-footer"><button type="button" className="btn ghost" disabled={saving} onClick={()=>setSelected(null)}>Cancelar</button><button className="btn primary" disabled={saving}>{saving?'Guardando…':create?'Crear usuario':'Guardar cambios'}</button></div>
      </form>
    </section>}
    <div className="card"><div className="toolbar"><input className="form-control search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar por usuario, RUT o rol" aria-label="Buscar usuarios"/><span className="helper">{users.length} usuarios registrados</span></div>
      {loading&&<div className="test-banner">Cargando usuarios…</div>}
      {error&&<div className="error-banner">{error}</div>}
      <div className="table-wrap omega-usuarios-tabla"><table className="data-table"><thead><tr><th>Usuario</th><th>RUT</th><th>Email</th><th>Perfil</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{filtered.map(u=><tr key={u.id_usuario}><td><b>{u.username}</b><small>{`${u.first_name||''} ${u.last_name||''}`.trim()||'Sin nombre'}</small></td><td>{u.rut}</td><td>{u.email||'—'}</td><td>{u.nombre_rol||'—'}</td><td><Tag value={u.estado_activo?'Activo':'Inactivo'}/></td><td><button className="btn tiny subtle" onClick={()=>{setSelected({type:'edit',id:u.id_usuario});setSubmitError('')}}>Editar</button></td></tr>)}</tbody></table></div>
      {!loading&&!filtered.length&&<div className="empty">No hay usuarios para mostrar.</div>}
    </div>
    </>}

  </>;
}
