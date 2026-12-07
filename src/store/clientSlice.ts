import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';

export interface UserAddress {
  id: number;
  address: string;
  city: string;
  country: string;
  postal_code: string | null;
  type: 'national' | 'international';
  place: {
    id: number;
    place: string;
  };
}

export interface ClientOrder {
  id: number;
  /**
   * The number the customer knows the order by.
   *
   * When staff edit a sale the backend replaces the record, and `orders[]`
   * shows only the live version — whose own `id` is one the customer has
   * never seen. `inherited_id` carries the original number across those
   * edits, so every screen shows `inherited_id ?? id`, never the raw `id`.
   */
  inherited_id?: number | null;
  type: string;
  status: 'expired' | 'pending' | 'paid' | 'sent' | 'cancelled';
  payment_type: string;
  enabled: boolean;
  shipment_price: number;
  totalPrice: string;
  address_data: unknown;
  dhl_code: string | null;
  expiresAt: string;
  createdAt: string | null;
}

export interface Client {
  clientId: string;
  name: string;
  email: string;
  address?: UserAddress[];
  phone?: string;
  orders?: ClientOrder[];
  // Add more fields as needed
}

interface ClientState {
  client: Client | null;
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const CLIENT_TOKEN_KEY = 'authToken';

export const getClient = createAsyncThunk(
  'client/getClient',
  async (_, { rejectWithValue }) => {
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem(CLIENT_TOKEN_KEY)
        : null;
    if (!token) return rejectWithValue('No token found');
    const response = await fetch('/api/client', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error('Failed to fetch client');
    return response.json() as Promise<Client>;
  },
);

export const updateClient = createAsyncThunk(
  'client/updateClient',
  async (client: Partial<Client>, { rejectWithValue }) => {
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem(CLIENT_TOKEN_KEY)
        : null;
    if (!token) return rejectWithValue('No token found');
    const response = await fetch('/api/client', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(client),
    });
    if (!response.ok) throw new Error('Failed to update client');
    return response.json() as Promise<Client>;
  },
);

export const createClient = createAsyncThunk(
  'client/createClient',
  async (client: Omit<Client, 'clientId'>) => {
    const response = await fetch('/api/client', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(client),
    });
    if (!response.ok) throw new Error('Failed to create client');
    const data = await response.json();
    if (typeof window !== 'undefined') {
      localStorage.setItem(CLIENT_TOKEN_KEY, data.token);
    }
    return data.client as Client;
  },
);

const initialState: ClientState = {
  client: null,
  status: 'idle',
  error: null,
};

const clientSlice = createSlice({
  name: 'client',
  initialState,
  reducers: {
    logout(state) {
      state.client = null;
      if (typeof window !== 'undefined') {
        localStorage.removeItem(CLIENT_TOKEN_KEY);
      }
    },
    setClient(state, action: PayloadAction<Client>) {
      state.client = action.payload;
      state.status = 'succeeded';
    },
    /**
     * Replaces one order in the cached profile.
     *
     * Cancelling answers with the updated order and then that order is gone:
     * it stops coming back in `orders[]` and its detail 404s, so there is
     * nothing to re-fetch. Writing the response straight into the store is
     * what keeps the account view honest until the next `customers/me`.
     */
    updateClientOrder(state, action: PayloadAction<ClientOrder>) {
      if (!state.client?.orders) return;
      state.client.orders = state.client.orders.map((order) =>
        order.id === action.payload.id ? action.payload : order,
      );
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(getClient.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(getClient.fulfilled, (state, action: PayloadAction<Client>) => {
        state.status = 'succeeded';
        state.client = action.payload;
      })
      .addCase(getClient.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message || null;
      })
      .addCase(updateClient.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(
        updateClient.fulfilled,
        (state, action: PayloadAction<Client>) => {
          state.status = 'succeeded';
          state.client = action.payload;
        },
      )
      .addCase(updateClient.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message || null;
      })
      .addCase(createClient.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(
        createClient.fulfilled,
        (state, action: PayloadAction<Client>) => {
          state.status = 'succeeded';
          state.client = action.payload;
        },
      )
      .addCase(createClient.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message || null;
      });
  },
});

export const { logout, setClient, updateClientOrder } = clientSlice.actions;
export default clientSlice.reducer;

// Selector to get the client from state
export const selectClient = (state: { client: ClientState }) =>
  state.client.client;
