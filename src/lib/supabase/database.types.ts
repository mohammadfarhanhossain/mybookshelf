export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          email: string
          username: string
          full_name: string | null
          profile_picture: string | null
          cover_photo: string | null
          display_name: string | null
          bio: string | null
          location: string | null
          city: string | null
          country: string | null
          latitude: number | null
          longitude: number | null
          website: string | null
          twitter_handle: string | null
          instagram_handle: string | null
          goodreads_url: string | null
          favorite_genre: string | null
          profile_visibility: 'public' | 'friends' | 'private'
          reputation_score: number
          lending_reputation: number | null
          borrowing_reputation: number | null
          total_books_read: number
          total_books_lent: number
          total_books_borrowed: number
          is_verified: boolean
          email_notifications: boolean
          dark_mode: boolean
          language: string
          default_lending_period: number
          yearly_goal: number
          current_year_count: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          email: string
          username: string
          full_name?: string | null
          profile_picture?: string | null
          cover_photo?: string | null
          display_name?: string | null
          bio?: string | null
          location?: string | null
          city?: string | null
          country?: string | null
          latitude?: number | null
          longitude?: number | null
          website?: string | null
          twitter_handle?: string | null
          instagram_handle?: string | null
          goodreads_url?: string | null
          favorite_genre?: string | null
          profile_visibility?: 'public' | 'friends' | 'private'
          reputation_score?: number
          lending_reputation?: number | null
          borrowing_reputation?: number | null
          total_books_read?: number
          total_books_lent?: number
          total_books_borrowed?: number
          is_verified?: boolean
          email_notifications?: boolean
          dark_mode?: boolean
          language?: string
          default_lending_period?: number
          yearly_goal?: number
          current_year_count?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string
          username?: string
          full_name?: string | null
          profile_picture?: string | null
          cover_photo?: string | null
          display_name?: string | null
          bio?: string | null
          location?: string | null
          city?: string | null
          country?: string | null
          latitude?: number | null
          longitude?: number | null
          website?: string | null
          twitter_handle?: string | null
          instagram_handle?: string | null
          goodreads_url?: string | null
          favorite_genre?: string | null
          profile_visibility?: 'public' | 'friends' | 'private'
          reputation_score?: number
          lending_reputation?: number | null
          borrowing_reputation?: number | null
          total_books_read?: number
          total_books_lent?: number
          total_books_borrowed?: number
          is_verified?: boolean
          email_notifications?: boolean
          dark_mode?: boolean
          language?: string
          default_lending_period?: number
          yearly_goal?: number
          current_year_count?: number
          created_at?: string
          updated_at?: string
        }
      }
      books: {
        Row: {
          id: string
          user_id: string
          title: string
          author: string
          isbn: string | null
          publisher: string | null
          publication_year: number | null
          pages: number | null
          language: string | null
          genre: string[]
          cover_image: string | null
          description: string | null
          format: 'hardcover' | 'paperback' | 'ebook' | 'audiobook'
          condition: string | null
          purchase_date: string | null
          purchase_price: number | null
          purchase_location: string | null
          purchase_currency: string
          purchase_link: string | null
          borrowed_owner_name: string | null
          borrowed_borrow_date: string | null
          borrowed_due_date: string | null
          borrowed_return_date: string | null
          ownership_status: 'owned' | 'borrowed_from_others' | 'wishlist' | 'sold' | 'lost'
          reading_status: 'to_read' | 'currently_reading' | 'completed' | 'abandoned'
          lending_status: 'available' | 'lent_out' | 'reserved'
          is_available_for_lending: boolean
          lending_condition: string | null
          rating: number | null
          review: string | null
          tags: string[]
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          title: string
          author: string
          isbn?: string | null
          publisher?: string | null
          publication_year?: number | null
          pages?: number | null
          language?: string | null
          genre?: string[]
          cover_image?: string | null
          description?: string | null
          format?: 'hardcover' | 'paperback' | 'ebook' | 'audiobook'
          condition?: string | null
          purchase_date?: string | null
          purchase_price?: number | null
          purchase_location?: string | null
          purchase_currency?: string
          purchase_link?: string | null
          borrowed_owner_name?: string | null
          borrowed_borrow_date?: string | null
          borrowed_due_date?: string | null
          borrowed_return_date?: string | null
          ownership_status?: 'owned' | 'borrowed_from_others' | 'wishlist' | 'sold' | 'lost'
          reading_status?: 'to_read' | 'currently_reading' | 'completed' | 'abandoned'
          lending_status?: 'available' | 'lent_out' | 'reserved'
          is_available_for_lending?: boolean
          lending_condition?: string | null
          rating?: number | null
          review?: string | null
          tags?: string[]
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          title?: string
          author?: string
          isbn?: string | null
          publisher?: string | null
          publication_year?: number | null
          pages?: number | null
          language?: string | null
          genre?: string[]
          cover_image?: string | null
          description?: string | null
          format?: 'hardcover' | 'paperback' | 'ebook' | 'audiobook'
          condition?: string | null
          purchase_date?: string | null
          purchase_price?: number | null
          purchase_location?: string | null
          purchase_currency?: string
          purchase_link?: string | null
          borrowed_owner_name?: string | null
          borrowed_borrow_date?: string | null
          borrowed_due_date?: string | null
          borrowed_return_date?: string | null
          ownership_status?: 'owned' | 'borrowed_from_others' | 'wishlist' | 'sold' | 'lost'
          reading_status?: 'to_read' | 'currently_reading' | 'completed' | 'abandoned'
          lending_status?: 'available' | 'lent_out' | 'reserved'
          is_available_for_lending?: boolean
          lending_condition?: string | null
          rating?: number | null
          review?: string | null
          tags?: string[]
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      reading_journeys: {
        Row: {
          id: string
          user_id: string
          book_id: string
          journey_number: number
          status: 'in_progress' | 'completed' | 'abandoned'
          visibility: 'private' | 'connections' | 'public'
          started_at: string
          finished_at: string | null
          abandoned_at: string | null
          is_hidden_by_owner: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          book_id: string
          journey_number?: number
          status?: 'in_progress' | 'completed' | 'abandoned'
          visibility?: 'private' | 'connections' | 'public'
          started_at?: string
          finished_at?: string | null
          abandoned_at?: string | null
          is_hidden_by_owner?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          book_id?: string
          journey_number?: number
          status?: 'in_progress' | 'completed' | 'abandoned'
          visibility?: 'private' | 'connections' | 'public'
          started_at?: string
          finished_at?: string | null
          abandoned_at?: string | null
          is_hidden_by_owner?: boolean
          created_at?: string
          updated_at?: string
        }
      }
      reading_sessions: {
        Row: {
          id: string
          journey_id: string | null
          book_id: string
          user_id: string
          start_page: number | null
          end_page: number | null
          pages_read: number | null
          duration_minutes: number | null
          session_date: string
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          journey_id?: string | null
          book_id: string
          user_id: string
          start_page?: number | null
          end_page?: number | null
          pages_read?: number | null
          duration_minutes?: number | null
          session_date?: string
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          journey_id?: string | null
          book_id?: string
          user_id?: string
          start_page?: number | null
          end_page?: number | null
          pages_read?: number | null
          duration_minutes?: number | null
          session_date?: string
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      reading_thoughts: {
        Row: {
          id: string
          journey_id: string | null
          book_id: string
          user_id: string
          content: string
          page_number: number | null
          note_type: 'quote' | 'thought' | 'analysis' | 'spoiler'
          visibility: 'private' | 'connections' | 'public'
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          journey_id?: string | null
          book_id: string
          user_id: string
          content: string
          page_number?: number | null
          note_type?: 'quote' | 'thought' | 'analysis' | 'spoiler'
          visibility?: 'private' | 'connections' | 'public'
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          journey_id?: string | null
          book_id?: string
          user_id?: string
          content?: string
          page_number?: number | null
          note_type?: 'quote' | 'thought' | 'analysis' | 'spoiler'
          visibility?: 'private' | 'connections' | 'public'
          created_at?: string
          updated_at?: string
        }
      }
      collections: {
        Row: {
          id: string
          user_id: string
          name: string
          description: string | null
          is_public: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          description?: string | null
          is_public?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          description?: string | null
          is_public?: boolean
          created_at?: string
          updated_at?: string
        }
      }
      collection_books: {
        Row: {
          id: string
          collection_id: string
          book_id: string
          added_at: string
        }
        Insert: {
          id?: string
          collection_id: string
          book_id: string
          added_at?: string
        }
        Update: {
          id?: string
          collection_id?: string
          book_id?: string
          added_at?: string
        }
      }
      notifications: {
        Row: {
          id: string
          user_id: string
          type: 'info' | 'success' | 'warning' | 'error'
          message: string
          is_read: boolean
          link: string | null
          related_user_id: string | null
          related_post_id: string | null
          related_friendship_id: string | null
          related_book_request_id: string | null
          related_comment_id: string | null
          notification_category: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          type?: 'info' | 'success' | 'warning' | 'error'
          message: string
          is_read?: boolean
          link?: string | null
          related_user_id?: string | null
          related_post_id?: string | null
          related_friendship_id?: string | null
          related_book_request_id?: string | null
          related_comment_id?: string | null
          notification_category?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          type?: 'info' | 'success' | 'warning' | 'error'
          message?: string
          is_read?: boolean
          link?: string | null
          related_user_id?: string | null
          related_post_id?: string | null
          related_friendship_id?: string | null
          related_book_request_id?: string | null
          related_comment_id?: string | null
          notification_category?: string | null
          created_at?: string
        }
      }
      conversations: {
        Row: {
          id: string
          title: string | null
          is_group: boolean
          created_by: string | null
          borrow_request_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          title?: string | null
          is_group?: boolean
          created_by?: string | null
          borrow_request_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          title?: string | null
          is_group?: boolean
          created_by?: string | null
          borrow_request_id?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      conversation_participants: {
        Row: {
          id: string
          conversation_id: string
          user_id: string
          role: 'admin' | 'member'
          last_read_at: string | null
          is_muted: boolean
          created_at: string
        }
        Insert: {
          id?: string
          conversation_id: string
          user_id: string
          role?: 'admin' | 'member'
          last_read_at?: string | null
          is_muted?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          conversation_id?: string
          user_id?: string
          role?: 'admin' | 'member'
          last_read_at?: string | null
          is_muted?: boolean
          created_at?: string
        }
      }
      messages: {
        Row: {
          id: string
          conversation_id: string
          sender_id: string
          content: string
          message_type: 'text' | 'image' | 'book_share' | 'collection_share' | 'location'
          created_at: string
        }
        Insert: {
          id?: string
          conversation_id: string
          sender_id: string
          content: string
          message_type?: 'text' | 'image' | 'book_share' | 'collection_share' | 'location'
          created_at?: string
        }
        Update: {
          id?: string
          conversation_id?: string
          sender_id?: string
          content?: string
          message_type?: 'text' | 'image' | 'book_share' | 'collection_share' | 'location'
          created_at?: string
        }
      }
      book_reviews: {
        Row: {
          id: string
          book_id: string
          user_id: string
          rating: number
          review_text: string | null
          contains_spoilers: boolean
          tags: string[]
          helpful_count: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          book_id: string
          user_id: string
          rating: number
          review_text?: string | null
          contains_spoilers?: boolean
          tags?: string[]
          helpful_count?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          book_id?: string
          user_id?: string
          rating?: number
          review_text?: string | null
          contains_spoilers?: boolean
          tags?: string[]
          helpful_count?: number
          created_at?: string
          updated_at?: string
        }
      }
      review_votes: {
        Row: {
          id: string
          review_id: string
          user_id: string
          is_helpful: boolean
          created_at: string
        }
        Insert: {
          id?: string
          review_id: string
          user_id: string
          is_helpful: boolean
          created_at?: string
        }
        Update: {
          id?: string
          review_id?: string
          user_id?: string
          is_helpful?: boolean
          created_at?: string
        }
      }
      posts: {
        Row: {
          id: string
          user_id: string
          book_id: string | null
          content: string
          visibility: 'public' | 'connections' | 'private'
          likes_count: number
          comments_count: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          book_id?: string | null
          content: string
          visibility?: 'public' | 'connections' | 'private'
          likes_count?: number
          comments_count?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          book_id?: string | null
          content?: string
          visibility?: 'public' | 'connections' | 'private'
          likes_count?: number
          comments_count?: number
          created_at?: string
          updated_at?: string
        }
      }
      post_comments: {
        Row: {
          id: string
          post_id: string
          user_id: string
          parent_id: string | null
          content: string
          created_at: string
        }
        Insert: {
          id?: string
          post_id: string
          user_id: string
          parent_id?: string | null
          content: string
          created_at?: string
        }
        Update: {
          id?: string
          post_id?: string
          user_id?: string
          parent_id?: string | null
          content?: string
          created_at?: string
        }
      }
      friendships: {
        Row: {
          id: string
          requester_id: string
          addressee_id: string
          status: 'pending' | 'accepted' | 'declined' | 'blocked'
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          requester_id: string
          addressee_id: string
          status?: 'pending' | 'accepted' | 'declined' | 'blocked'
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          requester_id?: string
          addressee_id?: string
          status?: 'pending' | 'accepted' | 'declined' | 'blocked'
          created_at?: string
          updated_at?: string
        }
      }
      follows: {
        Row: {
          id: string
          follower_id: string
          following_id: string
          created_at: string
        }
        Insert: {
          id?: string
          follower_id: string
          following_id: string
          created_at?: string
        }
        Update: {
          id?: string
          follower_id?: string
          following_id?: string
          created_at?: string
        }
      }
      ai_usage: {
        Row: {
          id: string
          user_id: string
          feature: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          feature: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          feature?: string
          created_at?: string
        }
      }
      ai_insights: {
        Row: {
          id: string
          owner_id: string
          kind: string
          ref_id: string
          content: Json
          created_at: string
        }
        Insert: {
          id?: string
          owner_id: string
          kind: string
          ref_id: string
          content: Json
          created_at?: string
        }
        Update: {
          id?: string
          owner_id?: string
          kind?: string
          ref_id?: string
          content?: Json
          created_at?: string
        }
      }
    }
    Views: {
      journey_stats_view: {
        Row: {
          journey_id: string | null
          book_id: string | null
          user_id: string | null
          total_sessions: number | null
          total_minutes: number | null
          total_pages: number | null
          notes_count: number | null
          avg_pages_per_session: number | null
        }
      }
    }
    Functions: {
      get_total_pages_read: {
        Args: { user_uuid: string }
        Returns: number
      }
      get_reading_analytics: {
        Args: { user_uuid: string }
        Returns: Json
      }
      is_follower: {
        Args: { follower: string; following: string }
        Returns: boolean
      }
      are_friends: {
        Args: { user_a: string; user_b: string }
        Returns: boolean
      }
      are_connected: {
        Args: { user_a: string; user_b: string }
        Returns: boolean
      }
    }
    Enums: {
      book_format: 'hardcover' | 'paperback' | 'ebook' | 'audiobook'
      ownership_status: 'owned' | 'borrowed_from_others' | 'wishlist' | 'sold' | 'lost'
      reading_status: 'to_read' | 'currently_reading' | 'completed' | 'abandoned'
      lending_status: 'available' | 'lent_out' | 'reserved'
      notification_type: 'info' | 'success' | 'warning' | 'error'
    }
  }
}

// Helper types
export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
export type InsertTables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Insert']
export type UpdateTables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Update']
export type Enums<T extends keyof Database['public']['Enums']> = Database['public']['Enums'][T]

// Convenience types
export type Profile = Tables<'profiles'>
export type Book = Tables<'books'>
export type Collection = Tables<'collections'>
export type ReadingJourney = Tables<'reading_journeys'>
export type ReadingSession = Tables<'reading_sessions'>
export type ReadingThought = Tables<'reading_thoughts'>
export type Notification = Tables<'notifications'>
