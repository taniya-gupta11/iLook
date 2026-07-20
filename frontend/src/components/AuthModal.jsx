import { useState } from 'react';

const API_BASE_URL = "http://localhost:8000";

export default function AuthModal({ onLogin }) {
  const [email, setEmail] = useState('');
  const [isRegister, setIsRegister] = useState(false);
  const [message, setMessage] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage('');
    try {
      if (isRegister) {
        // Register
        const res = await fetch(`${API_BASE_URL}/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        if (!res.ok) {
          const error = await res.json();
          throw new Error(error.detail || 'Registration failed');
        }
        setMessage('Registered! Await admin activation.');
        setIsRegister(false);
      } else {
        // Fast login using query parameter
        const res = await fetch(`${API_BASE_URL}/auth/check?email=${encodeURIComponent(email)}`, {
  method: 'POST',
});
if (res.status === 404) throw new Error('User not found. Please register.');
if (res.status === 403) throw new Error('Account not activated.');
if (!res.ok) throw new Error('Login failed');
onLogin(email);
      }
    } catch (err) {
      setMessage(err.message);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 p-6 rounded-xl w-96">
        <h2 className="text-white text-xl mb-4">{isRegister ? 'Register' : 'Login'}</h2>
        <form onSubmit={handleSubmit}>
          <input
            type="email"
            placeholder="Email"
            className="w-full p-2 mb-3 rounded bg-gray-700 text-white"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <button type="submit" className="w-full bg-blue-600 py-2 rounded text-white">
            {isRegister ? 'Register' : 'Login'}
          </button>
        </form>
        {message && <p className="text-sm text-center mt-2 text-yellow-400">{message}</p>}
        <button
          onClick={() => setIsRegister(!isRegister)}
          className="text-blue-400 text-sm mt-3 w-full text-center"
        >
          {isRegister ? 'Already have an account? Login' : 'Need an account? Register'}
        </button>
      </div>
    </div>
  );
}