export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      alimentacoes: {
        Row: {
          arquivo_bytes: number
          arquivo_hash: string
          arquivo_mime: string
          arquivo_path: string
          atualizado_em: string
          canal: string
          contrato_id: string
          criado_em: string
          decidida_em: string | null
          decidida_por: string | null
          enviada_por: string
          extracao: Json | null
          id: string
          mensagem_externa_id: string | null
          motivo_recusa: string | null
          org_id: string
          status: Database["public"]["Enums"]["status_alimentacao"]
          tipo: Database["public"]["Enums"]["tipo_alimentacao"]
          transcricao: string | null
          transcricao_origem: string | null
        }
        Insert: {
          arquivo_bytes: number
          arquivo_hash: string
          arquivo_mime: string
          arquivo_path: string
          atualizado_em?: string
          canal?: string
          contrato_id: string
          criado_em?: string
          decidida_em?: string | null
          decidida_por?: string | null
          enviada_por: string
          extracao?: Json | null
          id?: string
          mensagem_externa_id?: string | null
          motivo_recusa?: string | null
          org_id: string
          status?: Database["public"]["Enums"]["status_alimentacao"]
          tipo: Database["public"]["Enums"]["tipo_alimentacao"]
          transcricao?: string | null
          transcricao_origem?: string | null
        }
        Update: {
          arquivo_bytes?: number
          arquivo_hash?: string
          arquivo_mime?: string
          arquivo_path?: string
          atualizado_em?: string
          canal?: string
          contrato_id?: string
          criado_em?: string
          decidida_em?: string | null
          decidida_por?: string | null
          enviada_por?: string
          extracao?: Json | null
          id?: string
          mensagem_externa_id?: string | null
          motivo_recusa?: string | null
          org_id?: string
          status?: Database["public"]["Enums"]["status_alimentacao"]
          tipo?: Database["public"]["Enums"]["tipo_alimentacao"]
          transcricao?: string | null
          transcricao_origem?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alimentacoes_contrato_fk"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alimentacoes_decidida_por_fk"
            columns: ["decidida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alimentacoes_enviada_por_fk"
            columns: ["enviada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alimentacoes_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      lancamentos_excluidos: {
        Row: {
          competencia: string
          contrato_id: string
          dados: Json
          data: string | null
          descricao: string
          excluido_em: string
          excluido_por: string
          id: string
          importacao_chave: string | null
          lancamento_id: string
          motivo: string
          org_id: string
          previsto_id: string | null
          restaurado_em: string | null
          restaurado_por: string | null
          valor: number
        }
        Insert: {
          competencia: string
          contrato_id: string
          dados: Json
          data?: string | null
          descricao: string
          excluido_em?: string
          excluido_por: string
          id?: string
          importacao_chave?: string | null
          lancamento_id: string
          motivo: string
          org_id: string
          previsto_id?: string | null
          restaurado_em?: string | null
          restaurado_por?: string | null
          valor: number
        }
        Update: {
          restaurado_em?: string | null
          restaurado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lancamentos_excluidos_excluido_por_fk"
            columns: ["excluido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_excluidos_contrato_fk"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
        ]
      }
      previstos_conecta: {
        Row: {
          atualizado_em: string
          conta_bancaria_id: string | null
          contrato_id: string
          criado_em: string
          criado_por: string
          descricao: string
          forma_pagamento: Database["public"]["Enums"]["forma_pagamento"] | null
          fornecedor_id: string | null
          id: string
          lancamento_id: string | null
          motivo_cancelamento: string | null
          org_id: string
          pago_em: string | null
          parcela: number | null
          parcelas: number | null
          rubrica_id: string | null
          sentido: string
          serie_id: string | null
          status: string
          unidade_id: string | null
          valor: number
          vencimento: string
        }
        Insert: {
          atualizado_em?: string
          conta_bancaria_id?: string | null
          contrato_id: string
          criado_em?: string
          criado_por: string
          descricao: string
          forma_pagamento?: Database["public"]["Enums"]["forma_pagamento"] | null
          fornecedor_id?: string | null
          id?: string
          lancamento_id?: string | null
          motivo_cancelamento?: string | null
          org_id: string
          pago_em?: string | null
          parcela?: number | null
          parcelas?: number | null
          rubrica_id?: string | null
          sentido: string
          serie_id?: string | null
          status?: string
          unidade_id?: string | null
          valor: number
          vencimento: string
        }
        Update: {
          atualizado_em?: string
          conta_bancaria_id?: string | null
          contrato_id?: string
          criado_em?: string
          criado_por?: string
          descricao?: string
          forma_pagamento?: Database["public"]["Enums"]["forma_pagamento"] | null
          fornecedor_id?: string | null
          id?: string
          lancamento_id?: string | null
          motivo_cancelamento?: string | null
          org_id?: string
          pago_em?: string | null
          parcela?: number | null
          parcelas?: number | null
          rubrica_id?: string | null
          sentido?: string
          serie_id?: string | null
          status?: string
          unidade_id?: string | null
          valor?: number
          vencimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "previstos_conecta_contrato_fk"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "previstos_conecta_unidade_fk"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "previstos_conecta_rubrica_fk"
            columns: ["rubrica_id"]
            isOneToOne: false
            referencedRelation: "rubricas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "previstos_conecta_fornecedor_fk"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "previstos_conecta_conta_fk"
            columns: ["conta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "contas_bancarias"
            referencedColumns: ["id"]
          },
        ]
      }
      mapeamentos_de_importacao: {
        Row: {
          atualizado_em: string
          contratante_id: string
          criado_em: string
          criado_por: string
          id: string
          mapeamento: Json
          nome: string
          org_id: string
          status: Database["public"]["Enums"]["status_generico"]
        }
        Insert: {
          atualizado_em?: string
          contratante_id: string
          criado_em?: string
          criado_por: string
          id?: string
          mapeamento: Json
          nome: string
          org_id: string
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Update: {
          atualizado_em?: string
          contratante_id?: string
          criado_em?: string
          criado_por?: string
          id?: string
          mapeamento?: Json
          nome?: string
          org_id?: string
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Relationships: [
          {
            foreignKeyName: "mapeamentos_de_importacao_contratante_fk"
            columns: ["contratante_id"]
            isOneToOne: false
            referencedRelation: "contratantes"
            referencedColumns: ["id"]
          },
        ]
      }
      contas_bancarias: {
        Row: {
          atualizado_em: string
          contratante_id: string
          criado_em: string
          id: string
          nome: string
          org_id: string
          status: Database["public"]["Enums"]["status_generico"]
        }
        Insert: {
          atualizado_em?: string
          contratante_id: string
          criado_em?: string
          id?: string
          nome: string
          org_id: string
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Update: {
          atualizado_em?: string
          contratante_id?: string
          criado_em?: string
          id?: string
          nome?: string
          org_id?: string
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Relationships: [
          {
            foreignKeyName: "contas_bancarias_contratante_fk"
            columns: ["contratante_id"]
            isOneToOne: false
            referencedRelation: "contratantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_bancarias_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedores: {
        Row: {
          atualizado_em: string
          contratante_id: string
          criado_em: string
          documento: string | null
          id: string
          nome: string
          org_id: string
          status: Database["public"]["Enums"]["status_generico"]
        }
        Insert: {
          atualizado_em?: string
          contratante_id: string
          criado_em?: string
          documento?: string | null
          id?: string
          nome: string
          org_id: string
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Update: {
          atualizado_em?: string
          contratante_id?: string
          criado_em?: string
          documento?: string | null
          id?: string
          nome?: string
          org_id?: string
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Relationships: [
          {
            foreignKeyName: "fornecedores_contratante_fk"
            columns: ["contratante_id"]
            isOneToOne: false
            referencedRelation: "contratantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedores_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      lancamentos_conecta: {
        Row: {
          alimentacao_id: string | null
          cheque_numero: string | null
          competencia: string
          conta_bancaria_id: string | null
          conta_destino_id: string | null
          contrato_id: string
          criado_em: string
          criado_por: string
          custo_de: string
          data: string | null
          descricao: string
          forma_pagamento: Database["public"]["Enums"]["forma_pagamento"] | null
          fornecedor_id: string | null
          id: string
          importacao_chave: string | null
          org_id: string
          origem: string
          responsavel: string | null
          rubrica_id: string | null
          sentido: string | null
          tipo: string
          unidade_id: string | null
          valor: number
        }
        Insert: {
          alimentacao_id?: string | null
          cheque_numero?: string | null
          competencia: string
          conta_bancaria_id?: string | null
          conta_destino_id?: string | null
          contrato_id: string
          criado_em?: string
          criado_por: string
          custo_de?: string
          data?: string | null
          descricao: string
          forma_pagamento?:
            | Database["public"]["Enums"]["forma_pagamento"]
            | null
          fornecedor_id?: string | null
          id?: string
          importacao_chave?: string | null
          org_id: string
          origem?: string
          responsavel?: string | null
          rubrica_id?: string | null
          sentido?: string | null
          tipo?: string
          unidade_id?: string | null
          valor: number
        }
        Update: {
          alimentacao_id?: string | null
          cheque_numero?: string | null
          competencia?: string
          conta_bancaria_id?: string | null
          conta_destino_id?: string | null
          contrato_id?: string
          criado_em?: string
          criado_por?: string
          custo_de?: string
          data?: string | null
          descricao?: string
          forma_pagamento?:
            | Database["public"]["Enums"]["forma_pagamento"]
            | null
          fornecedor_id?: string | null
          id?: string
          importacao_chave?: string | null
          org_id?: string
          origem?: string
          responsavel?: string | null
          rubrica_id?: string | null
          sentido?: string | null
          tipo?: string
          unidade_id?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "lancamentos_conecta_alimentacao_fk"
            columns: ["alimentacao_id"]
            isOneToOne: true
            referencedRelation: "alimentacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_conecta_conta_bancaria_fk"
            columns: ["conta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "contas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_conecta_conta_destino_fk"
            columns: ["conta_destino_id"]
            isOneToOne: false
            referencedRelation: "contas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_conecta_contrato_fk"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_conecta_criado_por_fk"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_conecta_fornecedor_fk"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_conecta_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_conecta_rubrica_fk"
            columns: ["rubrica_id"]
            isOneToOne: false
            referencedRelation: "rubricas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_conecta_unidade_fk"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_telas_ocultas: {
        Row: {
          contrato_id: string
          criado_em: string
          modulo: string
          tipo: Database["public"]["Enums"]["tipo_usuario"]
        }
        Insert: {
          contrato_id: string
          criado_em?: string
          modulo: string
          tipo: Database["public"]["Enums"]["tipo_usuario"]
        }
        Update: {
          contrato_id?: string
          criado_em?: string
          modulo?: string
          tipo?: Database["public"]["Enums"]["tipo_usuario"]
        }
        Relationships: [
          {
            foreignKeyName: "contrato_telas_ocultas_contrato_fk"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
        ]
      }
      fechamentos_de_mes: {
        Row: {
          atualizado_em: string
          competencia: string
          contrato_id: string
          criado_em: string
          fechado_em: string
          fechado_por: string
          id: string
          motivo_reabertura: string | null
          org_id: string
          reaberto_em: string | null
          reaberto_por: string | null
        }
        Insert: {
          atualizado_em?: string
          competencia: string
          contrato_id: string
          criado_em?: string
          fechado_em?: string
          fechado_por: string
          id?: string
          motivo_reabertura?: string | null
          org_id: string
          reaberto_em?: string | null
          reaberto_por?: string | null
        }
        Update: {
          atualizado_em?: string
          competencia?: string
          contrato_id?: string
          criado_em?: string
          fechado_em?: string
          fechado_por?: string
          id?: string
          motivo_reabertura?: string | null
          org_id?: string
          reaberto_em?: string | null
          reaberto_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fechamentos_de_mes_contrato_fk"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fechamentos_de_mes_fechado_por_fk"
            columns: ["fechado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fechamentos_de_mes_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fechamentos_de_mes_reaberto_por_fk"
            columns: ["reaberto_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      fechamento_saldos: {
        Row: {
          conta_bancaria_id: string
          criado_em: string
          fechamento_id: string
          id: string
          org_id: string
          saldo_calculado: number
          saldo_extrato: number
        }
        Insert: {
          conta_bancaria_id: string
          criado_em?: string
          fechamento_id: string
          id?: string
          org_id: string
          saldo_calculado: number
          saldo_extrato: number
        }
        Update: {
          conta_bancaria_id?: string
          criado_em?: string
          fechamento_id?: string
          id?: string
          org_id?: string
          saldo_calculado?: number
          saldo_extrato?: number
        }
        Relationships: [
          {
            foreignKeyName: "fechamento_saldos_conta_fk"
            columns: ["conta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "contas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fechamento_saldos_fechamento_fk"
            columns: ["fechamento_id"]
            isOneToOne: false
            referencedRelation: "fechamentos_de_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fechamento_saldos_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      saldos_de_abertura: {
        Row: {
          atualizado_em: string
          competencia: string
          conta_bancaria_id: string
          criado_em: string
          id: string
          org_id: string
          saldo: number
        }
        Insert: {
          atualizado_em?: string
          competencia: string
          conta_bancaria_id: string
          criado_em?: string
          id?: string
          org_id: string
          saldo: number
        }
        Update: {
          atualizado_em?: string
          competencia?: string
          conta_bancaria_id?: string
          criado_em?: string
          id?: string
          org_id?: string
          saldo?: number
        }
        Relationships: [
          {
            foreignKeyName: "saldos_de_abertura_conta_fk"
            columns: ["conta_bancaria_id"]
            isOneToOne: false
            referencedRelation: "contas_bancarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saldos_de_abertura_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      tetos_de_permissao: {
        Row: {
          acao: string
          modulo: string
          tipo: Database["public"]["Enums"]["tipo_usuario"]
        }
        Insert: {
          acao: string
          modulo: string
          tipo: Database["public"]["Enums"]["tipo_usuario"]
        }
        Update: {
          acao?: string
          modulo?: string
          tipo?: Database["public"]["Enums"]["tipo_usuario"]
        }
        Relationships: []
      }
      rubricas: {
        Row: {
          atualizado_em: string
          chave: string
          contratante_id: string | null
          criado_em: string
          id: string
          natureza: Database["public"]["Enums"]["natureza_lancamento"]
          nome: string
          org_id: string
          pai_id: string | null
          palavras_chave: string[]
          status: Database["public"]["Enums"]["status_generico"]
        }
        Insert: {
          atualizado_em?: string
          chave: string
          contratante_id?: string | null
          criado_em?: string
          id?: string
          natureza?: Database["public"]["Enums"]["natureza_lancamento"]
          nome: string
          org_id: string
          pai_id?: string | null
          palavras_chave?: string[]
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Update: {
          atualizado_em?: string
          chave?: string
          contratante_id?: string | null
          criado_em?: string
          id?: string
          natureza?: Database["public"]["Enums"]["natureza_lancamento"]
          nome?: string
          org_id?: string
          pai_id?: string | null
          palavras_chave?: string[]
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Relationships: [
          {
            foreignKeyName: "rubricas_contratante_fk"
            columns: ["contratante_id"]
            isOneToOne: false
            referencedRelation: "contratantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rubricas_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rubricas_pai_fk"
            columns: ["pai_id"]
            isOneToOne: false
            referencedRelation: "rubricas"
            referencedColumns: ["id"]
          },
        ]
      }
      alocacoes: {
        Row: {
          atualizado_em: string
          contrato_id: string
          criado_em: string
          data_fim: string | null
          data_inicio: string
          funcao: string
          id: string
          org_id: string
          pessoa_id: string
          status: Database["public"]["Enums"]["status_alocacao"]
          unidade_id: string
        }
        Insert: {
          atualizado_em?: string
          contrato_id: string
          criado_em?: string
          data_fim?: string | null
          data_inicio: string
          funcao: string
          id?: string
          org_id: string
          pessoa_id: string
          status?: Database["public"]["Enums"]["status_alocacao"]
          unidade_id: string
        }
        Update: {
          atualizado_em?: string
          contrato_id?: string
          criado_em?: string
          data_fim?: string | null
          data_inicio?: string
          funcao?: string
          id?: string
          org_id?: string
          pessoa_id?: string
          status?: Database["public"]["Enums"]["status_alocacao"]
          unidade_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alocacoes_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alocacoes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alocacoes_pessoa_id_fkey"
            columns: ["pessoa_id"]
            isOneToOne: false
            referencedRelation: "pessoas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alocacoes_unidade_id_fkey"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      anexos: {
        Row: {
          arquivo_path: string
          bytes: number | null
          criado_em: string
          enviado_por: string
          id: string
          mime: string | null
          nome: string
          org_id: string
          solicitacao_id: string | null
        }
        Insert: {
          arquivo_path: string
          bytes?: number | null
          criado_em?: string
          enviado_por: string
          id?: string
          mime?: string | null
          nome: string
          org_id: string
          solicitacao_id?: string | null
        }
        Update: {
          arquivo_path?: string
          bytes?: number | null
          criado_em?: string
          enviado_por?: string
          id?: string
          mime?: string | null
          nome?: string
          org_id?: string
          solicitacao_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "anexos_enviado_por_fkey"
            columns: ["enviado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anexos_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anexos_solicitacao_id_fkey"
            columns: ["solicitacao_id"]
            isOneToOne: false
            referencedRelation: "solicitacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      auditoria: {
        Row: {
          acao: string
          criado_em: string
          detalhes: Json | null
          entidade: string
          entidade_id: string | null
          id: number
          ip: unknown
          org_id: string | null
          user_agent: string | null
          usuario_id: string | null
        }
        Insert: {
          acao: string
          criado_em?: string
          detalhes?: Json | null
          entidade: string
          entidade_id?: string | null
          id?: number
          ip?: unknown
          org_id?: string | null
          user_agent?: string | null
          usuario_id?: string | null
        }
        Update: {
          acao?: string
          criado_em?: string
          detalhes?: Json | null
          entidade?: string
          entidade_id?: string | null
          id?: number
          ip?: unknown
          org_id?: string | null
          user_agent?: string | null
          usuario_id?: string | null
        }
        Relationships: []
      }
      ciencias: {
        Row: {
          documento_hash: string
          documento_id: string
          documento_versao: number
          id: string
          ip: unknown
          justificativa: string | null
          org_id: string
          pessoa_id: string
          protocolo: string
          respondido_em: string
          tipo: Database["public"]["Enums"]["tipo_ciencia"]
          user_agent: string | null
          usuario_id: string
        }
        Insert: {
          documento_hash: string
          documento_id: string
          documento_versao: number
          id?: string
          ip?: unknown
          justificativa?: string | null
          org_id: string
          pessoa_id: string
          protocolo?: string
          respondido_em?: string
          tipo: Database["public"]["Enums"]["tipo_ciencia"]
          user_agent?: string | null
          usuario_id: string
        }
        Update: {
          documento_hash?: string
          documento_id?: string
          documento_versao?: number
          id?: string
          ip?: unknown
          justificativa?: string | null
          org_id?: string
          pessoa_id?: string
          protocolo?: string
          respondido_em?: string
          tipo?: Database["public"]["Enums"]["tipo_ciencia"]
          user_agent?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ciencias_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ciencias_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ciencias_pessoa_id_fkey"
            columns: ["pessoa_id"]
            isOneToOne: false
            referencedRelation: "pessoas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ciencias_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      codigos_verificacao: {
        Row: {
          codigo_hash: string
          criado_em: string
          expira_em: string
          finalidade: string
          id: string
          tentativas: number
          usado_em: string | null
          usuario_id: string
        }
        Insert: {
          codigo_hash: string
          criado_em?: string
          expira_em: string
          finalidade: string
          id?: string
          tentativas?: number
          usado_em?: string | null
          usuario_id: string
        }
        Update: {
          codigo_hash?: string
          criado_em?: string
          expira_em?: string
          finalidade?: string
          id?: string
          tentativas?: number
          usado_em?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "codigos_verificacao_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      competencias: {
        Row: {
          atualizado_em: string
          contrato_id: string
          criado_em: string
          fechada_em: string | null
          fechada_por: string | null
          id: string
          mes: string
          observacao: string | null
          org_id: string
          planilha_id: string
          status: Database["public"]["Enums"]["status_competencia"]
        }
        Insert: {
          atualizado_em?: string
          contrato_id: string
          criado_em?: string
          fechada_em?: string | null
          fechada_por?: string | null
          id?: string
          mes: string
          observacao?: string | null
          org_id: string
          planilha_id: string
          status?: Database["public"]["Enums"]["status_competencia"]
        }
        Update: {
          atualizado_em?: string
          contrato_id?: string
          criado_em?: string
          fechada_em?: string | null
          fechada_por?: string | null
          id?: string
          mes?: string
          observacao?: string | null
          org_id?: string
          planilha_id?: string
          status?: Database["public"]["Enums"]["status_competencia"]
        }
        Relationships: [
          {
            foreignKeyName: "competencias_contrato_fk"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competencias_fechada_por_fk"
            columns: ["fechada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competencias_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competencias_planilha_fk"
            columns: ["planilha_id", "contrato_id"]
            isOneToOne: false
            referencedRelation: "planilhas_de_custo"
            referencedColumns: ["id", "contrato_id"]
          },
        ]
      }
      contratantes: {
        Row: {
          atualizado_em: string
          cnpj: string | null
          criado_em: string
          demonstracao: boolean
          id: string
          nome: string
          org_id: string
          status: Database["public"]["Enums"]["status_generico"]
        }
        Insert: {
          atualizado_em?: string
          cnpj?: string | null
          criado_em?: string
          demonstracao?: boolean
          id?: string
          nome: string
          org_id: string
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Update: {
          atualizado_em?: string
          cnpj?: string | null
          criado_em?: string
          demonstracao?: boolean
          id?: string
          nome?: string
          org_id?: string
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Relationships: [
          {
            foreignKeyName: "contratantes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_unidades: {
        Row: {
          contrato_id: string
          unidade_id: string
        }
        Insert: {
          contrato_id: string
          unidade_id: string
        }
        Update: {
          contrato_id?: string
          unidade_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contrato_unidades_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrato_unidades_unidade_id_fkey"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      contratos: {
        Row: {
          atualizado_em: string
          contratante_id: string
          criado_em: string
          descricao: string | null
          id: string
          numero: string
          org_id: string
          status: Database["public"]["Enums"]["status_generico"]
          vigencia_fim: string | null
          vigencia_inicio: string | null
        }
        Insert: {
          atualizado_em?: string
          contratante_id: string
          criado_em?: string
          descricao?: string | null
          id?: string
          numero: string
          org_id: string
          status?: Database["public"]["Enums"]["status_generico"]
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Update: {
          atualizado_em?: string
          contratante_id?: string
          criado_em?: string
          descricao?: string | null
          id?: string
          numero?: string
          org_id?: string
          status?: Database["public"]["Enums"]["status_generico"]
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contratos_contratante_id_fkey"
            columns: ["contratante_id"]
            isOneToOne: false
            referencedRelation: "contratantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratos_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      documento_destinatarios: {
        Row: {
          contrato_id: string | null
          documento_id: string
          funcao: string | null
          id: string
          unidade_id: string | null
        }
        Insert: {
          contrato_id?: string | null
          documento_id: string
          funcao?: string | null
          id?: string
          unidade_id?: string | null
        }
        Update: {
          contrato_id?: string | null
          documento_id?: string
          funcao?: string | null
          id?: string
          unidade_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documento_destinatarios_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documento_destinatarios_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documento_destinatarios_unidade_id_fkey"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      documento_tipos: {
        Row: {
          categoria: Database["public"]["Enums"]["categoria_doc"]
          chave: string
          criado_em: string
          exige_2fa: boolean
          exige_ciencia: boolean
          id: string
          nome: string
          org_id: string
          prazo_ciencia_dias: number | null
          retencao_meses: number | null
          tipo_solicitacao_divergencia:
            | Database["public"]["Enums"]["tipo_solicitacao"]
            | null
          validade: string | null
        }
        Insert: {
          categoria: Database["public"]["Enums"]["categoria_doc"]
          chave: string
          criado_em?: string
          exige_2fa?: boolean
          exige_ciencia?: boolean
          id?: string
          nome: string
          org_id: string
          prazo_ciencia_dias?: number | null
          retencao_meses?: number | null
          tipo_solicitacao_divergencia?:
            | Database["public"]["Enums"]["tipo_solicitacao"]
            | null
          validade?: string | null
        }
        Update: {
          categoria?: Database["public"]["Enums"]["categoria_doc"]
          chave?: string
          criado_em?: string
          exige_2fa?: boolean
          exige_ciencia?: boolean
          id?: string
          nome?: string
          org_id?: string
          prazo_ciencia_dias?: number | null
          retencao_meses?: number | null
          tipo_solicitacao_divergencia?:
            | Database["public"]["Enums"]["tipo_solicitacao"]
            | null
          validade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documento_tipos_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      documentos: {
        Row: {
          arquivo_bytes: number | null
          arquivo_hash: string
          arquivo_path: string
          atualizado_em: string
          competencia: string | null
          criado_em: string
          descricao: string | null
          escopo: Database["public"]["Enums"]["escopo_documento"]
          id: string
          org_id: string
          pessoa_id: string | null
          prazo_ciencia: string | null
          publicado_em: string | null
          publicado_por: string | null
          status: Database["public"]["Enums"]["status_documento"]
          substitui_id: string | null
          tipo_id: string
          titulo: string
          valido_ate: string | null
          versao: number
        }
        Insert: {
          arquivo_bytes?: number | null
          arquivo_hash: string
          arquivo_path: string
          atualizado_em?: string
          competencia?: string | null
          criado_em?: string
          descricao?: string | null
          escopo: Database["public"]["Enums"]["escopo_documento"]
          id?: string
          org_id: string
          pessoa_id?: string | null
          prazo_ciencia?: string | null
          publicado_em?: string | null
          publicado_por?: string | null
          status?: Database["public"]["Enums"]["status_documento"]
          substitui_id?: string | null
          tipo_id: string
          titulo: string
          valido_ate?: string | null
          versao?: number
        }
        Update: {
          arquivo_bytes?: number | null
          arquivo_hash?: string
          arquivo_path?: string
          atualizado_em?: string
          competencia?: string | null
          criado_em?: string
          descricao?: string | null
          escopo?: Database["public"]["Enums"]["escopo_documento"]
          id?: string
          org_id?: string
          pessoa_id?: string | null
          prazo_ciencia?: string | null
          publicado_em?: string | null
          publicado_por?: string | null
          status?: Database["public"]["Enums"]["status_documento"]
          substitui_id?: string | null
          tipo_id?: string
          titulo?: string
          valido_ate?: string | null
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "documentos_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_pessoa_id_fkey"
            columns: ["pessoa_id"]
            isOneToOne: false
            referencedRelation: "pessoas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_publicado_por_fkey"
            columns: ["publicado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_substitui_id_fkey"
            columns: ["substitui_id"]
            isOneToOne: false
            referencedRelation: "documentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_tipo_id_fkey"
            columns: ["tipo_id"]
            isOneToOne: false
            referencedRelation: "documento_tipos"
            referencedColumns: ["id"]
          },
        ]
      }
      lancamento_anexos: {
        Row: {
          arquivo_path: string
          bytes: number
          criado_em: string
          enviado_por: string | null
          id: string
          lancamento_id: string
          mime: string
          nome: string
          org_id: string
        }
        Insert: {
          arquivo_path: string
          bytes: number
          criado_em?: string
          enviado_por?: string | null
          id?: string
          lancamento_id: string
          mime: string
          nome: string
          org_id: string
        }
        Update: {
          arquivo_path?: string
          bytes?: number
          criado_em?: string
          enviado_por?: string | null
          id?: string
          lancamento_id?: string
          mime?: string
          nome?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lancamento_anexos_enviado_por_fk"
            columns: ["enviado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamento_anexos_lancamento_fk"
            columns: ["lancamento_id"]
            isOneToOne: false
            referencedRelation: "lancamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamento_anexos_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      lancamentos: {
        Row: {
          atualizado_em: string
          categoria: string
          competencia_id: string
          conferido_em: string | null
          conferido_por: string | null
          contrato_id: string
          criado_em: string
          criado_por: string | null
          data_documento: string | null
          descricao: string
          id: string
          motivo_descarte: string | null
          natureza: Database["public"]["Enums"]["natureza_lancamento"]
          org_id: string
          origem: Database["public"]["Enums"]["origem_lancamento"]
          posto_id: string | null
          status: Database["public"]["Enums"]["status_lancamento"]
          sugestao: Json | null
          valor: number
        }
        Insert: {
          atualizado_em?: string
          categoria: string
          competencia_id: string
          conferido_em?: string | null
          conferido_por?: string | null
          contrato_id: string
          criado_em?: string
          criado_por?: string | null
          data_documento?: string | null
          descricao: string
          id?: string
          motivo_descarte?: string | null
          natureza: Database["public"]["Enums"]["natureza_lancamento"]
          org_id: string
          origem?: Database["public"]["Enums"]["origem_lancamento"]
          posto_id?: string | null
          status?: Database["public"]["Enums"]["status_lancamento"]
          sugestao?: Json | null
          valor: number
        }
        Update: {
          atualizado_em?: string
          categoria?: string
          competencia_id?: string
          conferido_em?: string | null
          conferido_por?: string | null
          contrato_id?: string
          criado_em?: string
          criado_por?: string | null
          data_documento?: string | null
          descricao?: string
          id?: string
          motivo_descarte?: string | null
          natureza?: Database["public"]["Enums"]["natureza_lancamento"]
          org_id?: string
          origem?: Database["public"]["Enums"]["origem_lancamento"]
          posto_id?: string | null
          status?: Database["public"]["Enums"]["status_lancamento"]
          sugestao?: Json | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "lancamentos_competencia_fk"
            columns: ["competencia_id", "contrato_id"]
            isOneToOne: false
            referencedRelation: "competencias"
            referencedColumns: ["id", "contrato_id"]
          },
          {
            foreignKeyName: "lancamentos_conferido_por_fk"
            columns: ["conferido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_criado_por_fk"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_posto_fk"
            columns: ["posto_id"]
            isOneToOne: false
            referencedRelation: "planilha_postos"
            referencedColumns: ["id"]
          },
        ]
      }
      notificacoes: {
        Row: {
          assunto: string
          canal: string
          corpo: string | null
          criado_em: string
          enviada_em: string | null
          erro: string | null
          id: string
          lida_em: string | null
          motivo: string | null
          org_id: string
          referencia_id: string | null
          referencia_tipo: string | null
          status: string
          tentativas: number
          usuario_id: string
        }
        Insert: {
          assunto: string
          canal: string
          corpo?: string | null
          criado_em?: string
          enviada_em?: string | null
          erro?: string | null
          id?: string
          lida_em?: string | null
          motivo?: string | null
          org_id: string
          referencia_id?: string | null
          referencia_tipo?: string | null
          status?: string
          tentativas?: number
          usuario_id: string
        }
        Update: {
          assunto?: string
          canal?: string
          corpo?: string | null
          criado_em?: string
          enviada_em?: string | null
          erro?: string | null
          id?: string
          lida_em?: string | null
          motivo?: string | null
          org_id?: string
          referencia_id?: string | null
          referencia_tipo?: string | null
          status?: string
          tentativas?: number
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notificacoes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notificacoes_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      organizacoes: {
        Row: {
          atualizado_em: string
          cnpj: string
          criado_em: string
          id: string
          nome: string
          slug: string
          status: Database["public"]["Enums"]["status_generico"]
        }
        Insert: {
          atualizado_em?: string
          cnpj: string
          criado_em?: string
          id?: string
          nome: string
          slug: string
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Update: {
          atualizado_em?: string
          cnpj?: string
          criado_em?: string
          id?: string
          nome?: string
          slug?: string
          status?: Database["public"]["Enums"]["status_generico"]
        }
        Relationships: []
      }
      perfil_categorias: {
        Row: {
          categoria: Database["public"]["Enums"]["categoria_doc"]
          perfil_id: string
        }
        Insert: {
          categoria: Database["public"]["Enums"]["categoria_doc"]
          perfil_id: string
        }
        Update: {
          categoria?: Database["public"]["Enums"]["categoria_doc"]
          perfil_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "perfil_categorias_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      perfil_permissoes: {
        Row: {
          acao: string
          modulo: string
          perfil_id: string
        }
        Insert: {
          acao: string
          modulo: string
          perfil_id: string
        }
        Update: {
          acao?: string
          modulo?: string
          perfil_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "perfil_permissoes_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      perfis: {
        Row: {
          aplica_a: Database["public"]["Enums"]["tipo_usuario"]
          chave: string
          criado_em: string
          descricao: string | null
          id: string
          nome: string
          org_id: string
        }
        Insert: {
          aplica_a: Database["public"]["Enums"]["tipo_usuario"]
          chave: string
          criado_em?: string
          descricao?: string | null
          id?: string
          nome: string
          org_id: string
        }
        Update: {
          aplica_a?: Database["public"]["Enums"]["tipo_usuario"]
          chave?: string
          criado_em?: string
          descricao?: string | null
          id?: string
          nome?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "perfis_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      pessoas: {
        Row: {
          atualizado_em: string
          cpf: string
          criado_em: string
          data_nascimento: string | null
          email_pessoal: string | null
          endereco: string | null
          foto_path: string | null
          id: string
          matricula: string | null
          nome: string
          org_id: string
          status: Database["public"]["Enums"]["status_generico"]
          telefone: string | null
        }
        Insert: {
          atualizado_em?: string
          cpf: string
          criado_em?: string
          data_nascimento?: string | null
          email_pessoal?: string | null
          endereco?: string | null
          foto_path?: string | null
          id?: string
          matricula?: string | null
          nome: string
          org_id: string
          status?: Database["public"]["Enums"]["status_generico"]
          telefone?: string | null
        }
        Update: {
          atualizado_em?: string
          cpf?: string
          criado_em?: string
          data_nascimento?: string | null
          email_pessoal?: string | null
          endereco?: string | null
          foto_path?: string | null
          id?: string
          matricula?: string | null
          nome?: string
          org_id?: string
          status?: Database["public"]["Enums"]["status_generico"]
          telefone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pessoas_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      planilha_postos: {
        Row: {
          beneficios: number
          cargo: string
          criado_em: string
          custos_indiretos: number
          encargos: number
          id: string
          insumos: number
          lucro: number
          ordem: number
          org_id: string
          planilha_id: string
          quantidade: number
          remuneracao: number
          salario_base: number
          tributos: number
          valor_total: number | null
          valor_unitario: number
        }
        Insert: {
          beneficios?: number
          cargo: string
          criado_em?: string
          custos_indiretos?: number
          encargos?: number
          id?: string
          insumos?: number
          lucro?: number
          ordem?: number
          org_id: string
          planilha_id: string
          quantidade: number
          remuneracao?: number
          salario_base?: number
          tributos?: number
          valor_total?: never
          valor_unitario: number
        }
        Update: {
          beneficios?: number
          cargo?: string
          criado_em?: string
          custos_indiretos?: number
          encargos?: number
          id?: string
          insumos?: number
          lucro?: number
          ordem?: number
          org_id?: string
          planilha_id?: string
          quantidade?: number
          remuneracao?: number
          salario_base?: number
          tributos?: number
          valor_total?: never
          valor_unitario?: number
        }
        Relationships: [
          {
            foreignKeyName: "planilha_postos_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilha_postos_planilha_fk"
            columns: ["planilha_id"]
            isOneToOne: false
            referencedRelation: "planilhas_de_custo"
            referencedColumns: ["id"]
          },
        ]
      }
      planilhas_de_custo: {
        Row: {
          arquivo_nome: string
          atualizado_em: string
          contrato_id: string
          criado_em: string
          id: string
          importada_por: string | null
          meses_execucao: number | null
          observacao: string | null
          org_id: string
          regime_tributario: string | null
          status: Database["public"]["Enums"]["status_generico"]
          valor_mensal: number
          versao: number
          vigente_desde: string
        }
        Insert: {
          arquivo_nome: string
          atualizado_em?: string
          contrato_id: string
          criado_em?: string
          id?: string
          importada_por?: string | null
          meses_execucao?: number | null
          observacao?: string | null
          org_id: string
          regime_tributario?: string | null
          status?: Database["public"]["Enums"]["status_generico"]
          valor_mensal: number
          versao: number
          vigente_desde: string
        }
        Update: {
          arquivo_nome?: string
          atualizado_em?: string
          contrato_id?: string
          criado_em?: string
          id?: string
          importada_por?: string | null
          meses_execucao?: number | null
          observacao?: string | null
          org_id?: string
          regime_tributario?: string | null
          status?: Database["public"]["Enums"]["status_generico"]
          valor_mensal?: number
          versao?: number
          vigente_desde?: string
        }
        Relationships: [
          {
            foreignKeyName: "planilhas_de_custo_contrato_fk"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilhas_de_custo_importada_por_fk"
            columns: ["importada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planilhas_de_custo_org_fk"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      regras_espelho: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          campo: string
          expressao: string
          org_id: string
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          campo: string
          expressao: string
          org_id: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          campo?: string
          expressao?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "regras_espelho_atualizado_por_fkey"
            columns: ["atualizado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "regras_espelho_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      sla_solicitacoes: {
        Row: {
          atualizado_em: string
          dias_uteis: number
          org_id: string
          tipo: Database["public"]["Enums"]["tipo_solicitacao"]
        }
        Insert: {
          atualizado_em?: string
          dias_uteis: number
          org_id: string
          tipo: Database["public"]["Enums"]["tipo_solicitacao"]
        }
        Update: {
          atualizado_em?: string
          dias_uteis?: number
          org_id?: string
          tipo?: Database["public"]["Enums"]["tipo_solicitacao"]
        }
        Relationships: [
          {
            foreignKeyName: "sla_solicitacoes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      solicitacao_eventos: {
        Row: {
          conteudo: string | null
          criado_em: string
          id: string
          interno: boolean
          solicitacao_id: string
          status_anterior:
            | Database["public"]["Enums"]["status_solicitacao"]
            | null
          status_novo: Database["public"]["Enums"]["status_solicitacao"] | null
          tipo: string
          usuario_id: string
        }
        Insert: {
          conteudo?: string | null
          criado_em?: string
          id?: string
          interno?: boolean
          solicitacao_id: string
          status_anterior?:
            | Database["public"]["Enums"]["status_solicitacao"]
            | null
          status_novo?: Database["public"]["Enums"]["status_solicitacao"] | null
          tipo: string
          usuario_id: string
        }
        Update: {
          conteudo?: string | null
          criado_em?: string
          id?: string
          interno?: boolean
          solicitacao_id?: string
          status_anterior?:
            | Database["public"]["Enums"]["status_solicitacao"]
            | null
          status_novo?: Database["public"]["Enums"]["status_solicitacao"] | null
          tipo?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "solicitacao_eventos_solicitacao_id_fkey"
            columns: ["solicitacao_id"]
            isOneToOne: false
            referencedRelation: "solicitacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitacao_eventos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      solicitacoes: {
        Row: {
          aberta_por: string
          atualizado_em: string
          concluida_em: string | null
          contrato_id: string | null
          criado_em: string
          descricao: string | null
          documento_id: string | null
          id: string
          org_id: string
          pessoa_id: string | null
          prazo: string | null
          protocolo: string
          responsavel_id: string | null
          status: Database["public"]["Enums"]["status_solicitacao"]
          tipo: Database["public"]["Enums"]["tipo_solicitacao"]
          titulo: string
          unidade_id: string | null
        }
        Insert: {
          aberta_por: string
          atualizado_em?: string
          concluida_em?: string | null
          contrato_id?: string | null
          criado_em?: string
          descricao?: string | null
          documento_id?: string | null
          id?: string
          org_id: string
          pessoa_id?: string | null
          prazo?: string | null
          protocolo?: string
          responsavel_id?: string | null
          status?: Database["public"]["Enums"]["status_solicitacao"]
          tipo: Database["public"]["Enums"]["tipo_solicitacao"]
          titulo: string
          unidade_id?: string | null
        }
        Update: {
          aberta_por?: string
          atualizado_em?: string
          concluida_em?: string | null
          contrato_id?: string | null
          criado_em?: string
          descricao?: string | null
          documento_id?: string | null
          id?: string
          org_id?: string
          pessoa_id?: string | null
          prazo?: string | null
          protocolo?: string
          responsavel_id?: string | null
          status?: Database["public"]["Enums"]["status_solicitacao"]
          tipo?: Database["public"]["Enums"]["tipo_solicitacao"]
          titulo?: string
          unidade_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "solicitacoes_aberta_por_fkey"
            columns: ["aberta_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitacoes_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitacoes_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitacoes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitacoes_pessoa_id_fkey"
            columns: ["pessoa_id"]
            isOneToOne: false
            referencedRelation: "pessoas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitacoes_responsavel_id_fkey"
            columns: ["responsavel_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitacoes_unidade_id_fkey"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      unidades: {
        Row: {
          atualizado_em: string
          cidade: string | null
          contratante_id: string
          criado_em: string
          endereco: string | null
          id: string
          nome: string
          org_id: string
          status: Database["public"]["Enums"]["status_generico"]
          uf: string | null
        }
        Insert: {
          atualizado_em?: string
          cidade?: string | null
          contratante_id: string
          criado_em?: string
          endereco?: string | null
          id?: string
          nome: string
          org_id: string
          status?: Database["public"]["Enums"]["status_generico"]
          uf?: string | null
        }
        Update: {
          atualizado_em?: string
          cidade?: string | null
          contratante_id?: string
          criado_em?: string
          endereco?: string | null
          id?: string
          nome?: string
          org_id?: string
          status?: Database["public"]["Enums"]["status_generico"]
          uf?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "unidades_contratante_id_fkey"
            columns: ["contratante_id"]
            isOneToOne: false
            referencedRelation: "contratantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unidades_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      usuario_escopos: {
        Row: {
          contrato_id: string | null
          criado_em: string
          id: string
          unidade_id: string | null
          usuario_id: string
        }
        Insert: {
          contrato_id?: string | null
          criado_em?: string
          id?: string
          unidade_id?: string | null
          usuario_id: string
        }
        Update: {
          contrato_id?: string | null
          criado_em?: string
          id?: string
          unidade_id?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usuario_escopos_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usuario_escopos_unidade_id_fkey"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usuario_escopos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      usuario_perfis: {
        Row: {
          perfil_id: string
          usuario_id: string
        }
        Insert: {
          perfil_id: string
          usuario_id: string
        }
        Update: {
          perfil_id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usuario_perfis_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usuario_perfis_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      usuarios: {
        Row: {
          atualizado_em: string
          criado_em: string
          email_login: string
          id: string
          nome: string
          org_id: string
          pessoa_id: string | null
          precisa_trocar_senha: boolean
          status: Database["public"]["Enums"]["status_generico"]
          telefone: string | null
          tipo: Database["public"]["Enums"]["tipo_usuario"]
          ultimo_acesso: string | null
        }
        Insert: {
          atualizado_em?: string
          criado_em?: string
          email_login: string
          id: string
          nome: string
          org_id: string
          pessoa_id?: string | null
          precisa_trocar_senha?: boolean
          status?: Database["public"]["Enums"]["status_generico"]
          telefone?: string | null
          tipo: Database["public"]["Enums"]["tipo_usuario"]
          ultimo_acesso?: string | null
        }
        Update: {
          atualizado_em?: string
          criado_em?: string
          email_login?: string
          id?: string
          nome?: string
          org_id?: string
          pessoa_id?: string | null
          precisa_trocar_senha?: boolean
          status?: Database["public"]["Enums"]["status_generico"]
          telefone?: string | null
          tipo?: Database["public"]["Enums"]["tipo_usuario"]
          ultimo_acesso?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "usuarios_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usuarios_pessoa_id_fkey"
            columns: ["pessoa_id"]
            isOneToOne: false
            referencedRelation: "pessoas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      auditoria_opcoes_de_filtro: {
        Args: never
        Returns: {
          campo: string
          valor: string
        }[]
      }
      categorias_permitidas: {
        Args: never
        Returns: Database["public"]["Enums"]["categoria_doc"][]
      }
      contas_do_contrato: {
        Args: { p_contrato: string }
        Returns: {
          competencia: string
          conta: string
          conta_id: string
          entradas: number
          saidas: number
          saldo_abertura: number | null
          transferencias_entrada: number
          transferencias_saida: number
        }[]
      }
      sugestoes_por_fornecedor: {
        Args: { p_contrato: string }
        Returns: {
          de: number
          fornecedor: string
          rubrica_id: string
          vezes: number
        }[]
      }
      corrigir_lancamento: {
        Args: { p_lancamento: string; p_rubrica: string; p_fornecedor?: string; p_conta_bancaria?: string }
        Returns: undefined
      }
      estado_para_importacao: {
        Args: { p_contrato: string }
        Returns: Json
      }
      lancar_manual: {
        Args: {
          p_contrato: string
          p_sentido: string
          p_data: string
          p_valor: number
          p_descricao: string
          p_rubrica: string
          p_fornecedor?: string
          p_conta_bancaria?: string
          p_unidade?: string
          p_forma?: Database["public"]["Enums"]["forma_pagamento"]
        }
        Returns: string
      }
      prever: {
        Args: {
          p_contrato: string
          p_sentido: string
          p_vencimento: string
          p_valor: number
          p_descricao: string
          p_rubrica?: string
          p_fornecedor?: string
          p_conta_bancaria?: string
          p_unidade?: string
          p_forma?: Database["public"]["Enums"]["forma_pagamento"]
          p_vezes?: number
        }
        Returns: number
      }
      pagar_previsto: {
        Args: { p_previsto: string; p_data: string; p_valor?: number; p_rubrica?: string; p_conta_bancaria?: string }
        Returns: string
      }
      cancelar_previsto: {
        Args: { p_previsto: string; p_motivo: string; p_seguintes?: boolean }
        Returns: number
      }
      editar_previsto: {
        Args: {
          p_previsto: string
          p_vencimento: string
          p_valor: number
          p_descricao: string
          p_rubrica?: string
          p_fornecedor?: string
          p_conta_bancaria?: string
          p_unidade?: string
          p_forma?: Database["public"]["Enums"]["forma_pagamento"]
          p_seguintes?: boolean
        }
        Returns: number
      }
      reabrir_previsto: {
        Args: { p_previsto: string }
        Returns: undefined
      }
      desfazer_pagamento: {
        Args: { p_previsto: string }
        Returns: string
      }
      editar_lancamento: {
        Args: {
          p_lancamento: string
          p_valor: number
          p_descricao: string
          p_data?: string
          p_rubrica?: string
          p_fornecedor?: string
          p_conta_bancaria?: string
          p_conta_destino?: string
          p_unidade?: string
          p_forma?: Database["public"]["Enums"]["forma_pagamento"]
          p_motivo?: string
        }
        Returns: undefined
      }
      excluir_lancamento: {
        Args: { p_lancamento: string; p_motivo: string }
        Returns: string
      }
      restaurar_lancamento: {
        Args: { p_excluido: string }
        Returns: string
      }
      transferir_entre_contas: {
        Args: {
          p_contrato: string
          p_data: string
          p_valor: number
          p_origem: string
          p_destino: string
          p_descricao?: string
        }
        Returns: string
      }
      buscar_lancamentos: {
        Args: { p_contrato?: string; p_mes?: string; p_lado?: string; p_busca?: string; p_limite?: number; p_pular?: number }
        Returns: {
          id: string
          contrato_id: string
          cliente: string
          data: string | null
          competencia: string
          descricao: string
          valor: number
          tipo: string
          lado: string | null
          origem: string
          custo_de: string
          rubrica: string | null
          fornecedor: string | null
          unidade: string | null
          conta: string | null
          conta_destino: string | null
          total_linhas: number
          total_entradas: number
          total_saidas: number
        }[]
      }
      editar_rubrica: {
        Args: { p_rubrica: string; p_nome: string; p_ativa: boolean }
        Returns: undefined
      }
      criar_rubrica: {
        Args: { p_contratante: string; p_nome: string; p_natureza?: string; p_pai?: string }
        Returns: string
      }
      previstos_do_contrato: {
        Args: { p_contrato: string }
        Returns: {
          id: string
          vencimento: string
          descricao: string
          valor: number
          sentido: string
          status: string
          pago_em: string | null
          rubrica: string | null
          fornecedor: string | null
          unidade: string | null
          conta_bancaria: string | null
        }[]
      }
      importar_lancamentos: {
        Args: { p_contrato: string; p_dados: Json }
        Returns: Json
      }
      pendencias_do_mes: {
        Args: { p_contrato: string; p_competencia: string }
        Returns: {
          descricao: string
          id: string
          rubrica: string | null
          tipo: string
          unidade: string | null
          valor: number | null
        }[]
      }
      saldos_para_fechar: {
        Args: { p_contrato: string; p_competencia: string }
        Returns: {
          abertura_informada: boolean
          conta: string
          conta_id: string
          entradas: number
          saidas: number
          saldo_abertura: number | null
          saldo_calculado: number | null
          saldo_seguinte: number | null
          transferencias: number
        }[]
      }
      fechar_mes: {
        Args: { p_contrato: string; p_competencia: string; p_extratos: Json }
        Returns: string
      }
      reabrir_mes: {
        Args: { p_contrato: string; p_competencia: string; p_motivo: string }
        Returns: string
      }
      meses_fechados: {
        Args: { p_contrato: string }
        Returns: {
          competencia: string
          fechado_em: string
        }[]
      }
      gerar_avisos_de_prazo: {
        Args: never
        Returns: {
          lembretes: number
          vencidos: number
        }[]
      }
      gerar_avisos_de_validade: { Args: never; Returns: number }
      gravar_planilha_de_custo: {
        Args: {
          p_arquivo: string
          p_contrato: string
          p_meses: number
          p_observacao: string
          p_postos: Json
          p_regime: string
          p_vigente_desde: string
        }
        Returns: {
          planilha_id: string
          versao: number
        }[]
      }
      importar_pessoas: { Args: { p_linhas: Json }; Returns: Json }
      pendencias_de_ciencia_do_contratante: {
        Args: never
        Returns: {
          alcancados: number
          documento_id: string
          pendentes: number
          prazo_ciencia: string
          publicado_em: string
          respondidos: number
          tipo_nome: string
          titulo: string
        }[]
      }
      pessoas_da_solicitacao: {
        Args: { p_solicitacao: string }
        Returns: {
          id: string
          nome: string
          tipo: Database["public"]["Enums"]["tipo_usuario"]
        }[]
      }
      minhas_telas_ocultas: {
        Args: never
        Returns: string[]
      }
      minhas_permissoes: {
        Args: never
        Returns: {
          acao: string
          modulo: string
        }[]
      }
      lancamentos_conecta_do_escopo: {
        Args: Record<PropertyKey, never>
        Returns: {
          competencia: string
          contrato_id: string
          contrato_numero: string
          custo_de: string
          descricao: string
          lancado_em: string
          lancamento_id: string
          natureza: string
          responsavel: string
          rubrica: string
          rubrica_chave: string
          subconta: string
          unidade_id: string
          unidade_nome: string
          valor: number
        }[]
      }
      pedidos_da_empresa: {
        Args: never
        Returns: {
          aberta_em: string
          concluida_em: string | null
          contrato_numero: string | null
          pessoa_nome: string | null
          prazo: string | null
          protocolo: string
          situacao: Database["public"]["Enums"]["status_solicitacao"]
          solicitacao_id: string
          tipo: Database["public"]["Enums"]["tipo_solicitacao"]
          unidade_nome: string | null
        }[]
      }
      quadro_da_empresa: {
        Args: never
        Returns: {
          contrato_id: string
          contrato_numero: string
          cpf_final: string
          data_inicio: string
          funcao: string
          matricula: string
          nome: string
          pessoa_id: string
          situacao: Database["public"]["Enums"]["status_alocacao"]
          unidade_id: string
          unidade_nome: string
        }[]
      }
      quadro_do_contratante: {
        Args: never
        Returns: {
          contrato_id: string
          contrato_numero: string
          cpf_final: string
          data_inicio: string
          funcao: string
          matricula: string
          nome: string
          pessoa_id: string
          situacao: Database["public"]["Enums"]["status_alocacao"]
          unidade_id: string
          unidade_nome: string
        }[]
      }
      conferir_alimentacao: {
        Args: {
          p_alimentacao: string
          p_cheque_numero?: string
          p_competencia: string
          p_conta_bancaria?: string
          p_conta_destino?: string
          p_custo_de?: string
          p_descricao: string
          p_forma_pagamento?: Database["public"]["Enums"]["forma_pagamento"]
          p_fornecedor?: string
          p_responsavel?: string
          p_rubrica: string | null
          p_tipo?: string
          p_unidade: string | null
          p_valor: number
        }
        Returns: string
      }
      registrar_ciencia: {
        Args: {
          p_documento: string
          p_ip: unknown
          p_justificativa: string
          p_tipo: Database["public"]["Enums"]["tipo_ciencia"]
          p_user_agent: string
          p_usuario: string
        }
        Returns: {
          ciencia_id: string
          protocolo: string
          respondido_em: string
          solicitacao_id: string
          solicitacao_protocolo: string
        }[]
      }
      relatorio_pendencias_de_ciencia: {
        Args: never
        Returns: {
          documento_id: string
          matricula: string
          pessoa_id: string
          pessoa_nome: string
          prazo_ciencia: string
          publicado_em: string
          tipo_nome: string
          titulo: string
        }[]
      }
      responder_solicitacao: {
        Args: { p_solicitacao: string; p_texto: string }
        Returns: undefined
      }
      responsaveis_possiveis: {
        Args: never
        Returns: {
          id: string
          nome: string
        }[]
      }
      resumo_do_documento: {
        Args: { p_documento: string }
        Returns: {
          confirmadas: number
          destinatarios: number
          divergencias: number
        }[]
      }
    }
    Enums: {
      categoria_doc:
        | "geral"
        | "contratual"
        | "sst"
        | "pessoal"
        | "medico"
        | "bancario"
        | "folha"
        | "jornada"
      escopo_documento: "individual" | "coletivo"
      forma_pagamento:
        | "pix"
        | "ted"
        | "cartao"
        | "boleto"
        | "dinheiro"
        | "cheque"
        | "bankline"
        | "saque"
      natureza_lancamento: "receita" | "despesa"
      origem_lancamento: "plataforma" | "whatsapp"
      status_alocacao: "ativa" | "afastado" | "ferias" | "encerrada"
      status_competencia: "aberta" | "fechada"
      status_documento: "rascunho" | "publicado" | "arquivado"
      status_generico: "ativo" | "inativo" | "arquivado"
      status_lancamento: "confirmado" | "em_conferencia" | "descartado"
      status_alimentacao: "pendente" | "conferida" | "recusada"
      tipo_alimentacao: "audio" | "foto" | "documento"
      status_solicitacao:
        | "aberta"
        | "em_analise"
        | "pendente_solicitante"
        | "aprovada"
        | "recusada"
        | "concluida"
        | "cancelada"
      tipo_ciencia: "confirmacao" | "divergencia"
      tipo_solicitacao:
        | "ferias"
        | "afastamento"
        | "correcao_ponto"
        | "substituicao"
        | "atualizacao_cadastral"
        | "ocorrencia"
        | "suporte"
        | "outro"
      tipo_usuario: "funcionario" | "contratante" | "interno" | "empresa"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      categoria_doc: [
        "geral",
        "contratual",
        "sst",
        "pessoal",
        "medico",
        "bancario",
        "folha",
        "jornada",
      ],
      escopo_documento: ["individual", "coletivo"],
      forma_pagamento: [
        "pix",
        "ted",
        "cartao",
        "boleto",
        "dinheiro",
        "cheque",
        "bankline",
        "saque",
      ],
      natureza_lancamento: ["receita", "despesa"],
      origem_lancamento: ["plataforma", "whatsapp"],
      status_alocacao: ["ativa", "afastado", "ferias", "encerrada"],
      status_competencia: ["aberta", "fechada"],
      status_documento: ["rascunho", "publicado", "arquivado"],
      status_generico: ["ativo", "inativo", "arquivado"],
      status_lancamento: ["confirmado", "em_conferencia", "descartado"],
      status_alimentacao: ["pendente", "conferida", "recusada"],
      tipo_alimentacao: ["audio", "foto", "documento"],
      status_solicitacao: [
        "aberta",
        "em_analise",
        "pendente_solicitante",
        "aprovada",
        "recusada",
        "concluida",
        "cancelada",
      ],
      tipo_ciencia: ["confirmacao", "divergencia"],
      tipo_solicitacao: [
        "ferias",
        "afastamento",
        "correcao_ponto",
        "substituicao",
        "atualizacao_cadastral",
        "ocorrencia",
        "suporte",
        "outro",
      ],
      tipo_usuario: ["funcionario", "contratante", "interno", "empresa"],
    },
  },
} as const
