import React from 'react';

export default function Mensajes({ error, ok }) {
  return (
    <>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {ok && <div className="success-banner" role="status">{ok}</div>}
    </>
  );
}
